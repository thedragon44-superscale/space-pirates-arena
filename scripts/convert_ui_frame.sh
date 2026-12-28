#!/usr/bin/env bash
# scripts/convert_ui_frame.sh
# Interactive converter for raw UI assets in ui/ -> optimized RGBA WebP files in src/assets/frames/.
# Supports filenames with spaces, optional transparent-margin auto-trimming, and HiDPI resize presets.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SRC_DIR="${REPO_ROOT}/ui"
OUT_DIR="${REPO_ROOT}/src/assets/frames"

if ! command -v cwebp >/dev/null 2>&1; then
  echo "Error: 'cwebp' is not installed. Install it with: sudo apt install webp" >&2
  exit 1
fi

HAS_PIL=0
if command -v python3 >/dev/null 2>&1 && python3 -c "from PIL import Image" >/dev/null 2>&1; then
  HAS_PIL=1
fi

if [[ ! -d "${SRC_DIR}" ]]; then
  echo "Error: Source folder not found: ${SRC_DIR}" >&2
  exit 1
fi

mkdir -p "${OUT_DIR}"

sanitize_stem() {
  local filename="$1"
  local stem="${filename%.*}"
  # Lowercase, replace non-alphanumeric runs with underscore, strip leading/trailing underscores
  printf '%s' "${stem}" \
    | tr '[:upper:]' '[:lower:]' \
    | sed -E 's/[^a-z0-9]+/_/g; s/^_+//; s/_+$//'
}

human_size() {
  local bytes="$1"
  if (( bytes >= 1048576 )); then
    awk -v b="${bytes}" 'BEGIN { printf "%.2f MB", b / 1048576 }'
  elif (( bytes >= 1024 )); then
    awk -v b="${bytes}" 'BEGIN { printf "%.1f KB", b / 1024 }'
  else
    printf '%d B' "${bytes}"
  fi
}

# Outputs: raw_w raw_h crop_x crop_y crop_w crop_h
inspect_image() {
  local filepath="$1"
  if (( HAS_PIL == 1 )); then
    python3 - "$filepath" <<'PY'
import sys
from PIL import Image

im = Image.open(sys.argv[1])
w, h = im.size
bbox = im.getbbox()
if bbox is None:
    print(f"{w} {h} 0 0 {w} {h}")
else:
    x0, y0, x1, y1 = bbox
    print(f"{w} {h} {x0} {y0} {x1 - x0} {y1 - y0}")
PY
  else
    echo "0 0 0 0 0 0"
  fi
}

convert_one() {
  local src_path="$1"
  local batch_mode="${2:-0}"
  local base_name
  base_name="$(basename "${src_path}")"

  local raw_w raw_h crop_x crop_y crop_w crop_h
  read -r raw_w raw_h crop_x crop_y crop_w crop_h < <(inspect_image "${src_path}")

  local raw_bytes
  raw_bytes="$(stat -c%s "${src_path}")"

  echo
  echo "============================================================"
  echo "Source: ${base_name} ($(human_size "${raw_bytes}"))"
  if (( raw_w > 0 )); then
    echo "  Raw dimensions     : ${raw_w} x ${raw_h}"
    if (( crop_w != raw_w || crop_h != raw_h )); then
      echo "  Trimmed alpha bbox : ${crop_w} x ${crop_h} (offset +${crop_x}, +${crop_y})"
    else
      echo "  Trimmed alpha bbox : already tight (${crop_w} x ${crop_h})"
    fi
  fi

  # 1. Auto-trim prompt
  local do_trim=0
  local eff_w="${raw_w}"
  local eff_h="${raw_h}"
  if (( HAS_PIL == 1 && (crop_w != raw_w || crop_h != raw_h) )); then
    if (( batch_mode == 1 )); then
      do_trim=1
    else
      local trim_ans=""
      read -r -p "Auto-trim transparent margins? [Y/n]: " trim_ans
      if [[ -z "${trim_ans}" || "${trim_ans}" =~ ^[Yy]$ ]]; then
        do_trim=1
      fi
    fi
    if (( do_trim == 1 )); then
      eff_w="${crop_w}"
      eff_h="${crop_h}"
    fi
  fi

  # 2. Resize selection
  local default_choice="1"
  if (( eff_w >= 2048 )); then
    default_choice="3"
  elif (( eff_w >= 1024 )); then
    default_choice="2"
  fi

  local target_w=0
  local target_h=0
  local resize_choice="${default_choice}"

  if (( eff_w > 0 )); then
    local w50=$(( (eff_w + 1) / 2 ))
    local h50=$(( (eff_h + 1) / 2 ))
    local w25=$(( (eff_w + 2) / 4 ))
    local h25=$(( (eff_h + 2) / 4 ))

    if (( batch_mode == 0 )); then
      echo "Resize options (base ${eff_w} x ${eff_h}):"
      echo "  [1] Keep native size (${eff_w} x ${eff_h})"
      echo "  [2] 50% scale        (${w50} x ${h50})"
      echo "  [3] 25% scale        (${w25} x ${h25})"
      echo "  [4] Custom max width (locks aspect ratio)"
      echo "  [5] Exact W x H"
      read -r -p "Select resize option [default ${default_choice}]: " resize_choice
      resize_choice="${resize_choice:-${default_choice}}"
    fi

    case "${resize_choice}" in
      1)
        target_w=0
        target_h=0
        ;;
      2)
        target_w="${w50}"
        target_h="${h50}"
        ;;
      3)
        target_w="${w25}"
        target_h="${h25}"
        ;;
      4)
        local custom_w=""
        read -r -p "Enter target width in px: " custom_w
        if [[ "${custom_w}" =~ ^[0-9]+$ ]] && (( custom_w > 0 )); then
          target_w="${custom_w}"
          target_h=0  # cwebp preserves aspect ratio when one dimension is 0
        else
          echo "Invalid width; keeping native size."
        fi
        ;;
      5)
        local custom_w="" custom_h=""
        read -r -p "Enter target width in px : " custom_w
        read -r -p "Enter target height in px: " custom_h
        if [[ "${custom_w}" =~ ^[0-9]+$ && "${custom_h}" =~ ^[0-9]+$ ]] && (( custom_w > 0 && custom_h > 0 )); then
          target_w="${custom_w}"
          target_h="${custom_h}"
        else
          echo "Invalid dimensions; keeping native size."
        fi
        ;;
      *)
        echo "Unrecognized option '${resize_choice}'; keeping native size."
        ;;
    esac
  fi

  # 3. Output filename
  local default_stem
  default_stem="$(sanitize_stem "${base_name}")"
  local out_stem="${default_stem}"
  if (( batch_mode == 0 )); then
    read -r -p "Output name (without .webp) [default: ${default_stem}]: " out_stem
    out_stem="${out_stem:-${default_stem}}"
    out_stem="$(sanitize_stem "${out_stem}.webp")"
  fi
  if [[ -z "${out_stem}" ]]; then
    out_stem="${default_stem:-ui_element}"
  fi

  local out_path="${OUT_DIR}/${out_stem}.webp"

  if [[ -f "${out_path}" && ${batch_mode} -eq 0 ]]; then
    local overwrite_ans=""
    read -r -p "File exists: src/assets/frames/${out_stem}.webp — overwrite? [y/N]: " overwrite_ans
    if [[ ! "${overwrite_ans}" =~ ^[Yy]$ ]]; then
      echo "Skipped ${base_name}."
      return 0
    fi
  fi

  # 4. Run cwebp
  local -a cmd=(cwebp -q 92 -m 6 -alpha_q 100)
  if (( do_trim == 1 )); then
    cmd+=(-crop "${crop_x}" "${crop_y}" "${crop_w}" "${crop_h}")
  fi
  if (( target_w > 0 || target_h > 0 )); then
    cmd+=(-resize "${target_w}" "${target_h}")
  fi
  cmd+=("${src_path}" -o "${out_path}")

  echo "Running: ${cmd[*]}"
  "${cmd[@]}" >/dev/null 2>&1

  local out_bytes
  out_bytes="$(stat -c%s "${out_path}")"
  local out_dims=""
  if (( HAS_PIL == 1 )); then
    local ow oh _ _ _ _
    read -r ow oh _ _ _ _ < <(inspect_image "${out_path}")
    out_dims=" (${ow} x ${oh})"
  fi

  echo "Saved  : src/assets/frames/${out_stem}.webp${out_dims} — $(human_size "${out_bytes}")"
  echo "CSS URL: url('../assets/frames/${out_stem}.webp')"
}

# Direct CLI mode: ./scripts/convert_ui_frame.sh "ui/wheel panel.png" [more files...]
if (( $# > 0 )); then
  for arg in "$@"; do
    resolved="${arg}"
    if [[ ! -f "${resolved}" && -f "${SRC_DIR}/${arg}" ]]; then
      resolved="${SRC_DIR}/${arg}"
    fi
    if [[ ! -f "${resolved}" ]]; then
      echo "Error: File not found: ${arg}" >&2
      continue
    fi
    convert_one "${resolved}" 0
  done
  exit 0
fi

# Interactive menu mode
shopt -s nullglob nocaseglob
while true; do
  files=("${SRC_DIR}"/*.{png,jpg,jpeg,webp,bmp,tif,tiff})
  if (( ${#files[@]} == 0 )); then
    echo "No image files found in ${SRC_DIR}"
    exit 0
  fi

  # Sort deterministically while preserving spaces in filenames
  mapfile -t files < <(printf '%s\n' "${files[@]}" | LC_ALL=C sort)

  echo
  echo "=== UI Asset -> WebP Converter (ui/ -> src/assets/frames/) ==="
  for i in "${!files[@]}"; do
    f="${files[$i]}"
    bn="$(basename "${f}")"
    sz="$(human_size "$(stat -c%s "${f}")")"
    if (( HAS_PIL == 1 )); then
      read -r rw rh _ _ _ _ < <(inspect_image "${f}")
      printf '  [%d] %-32s %5dx%-5d  (%s)\n' "$((i + 1))" "${bn}" "${rw}" "${rh}" "${sz}"
    else
      printf '  [%d] %-32s (%s)\n' "$((i + 1))" "${bn}" "${sz}"
    fi
  done
  echo "  [A] Convert ALL (auto-trim + smart HiDPI scale)"
  echo "  [Q] Quit"
  echo

  choice=""
  read -r -p "Select an image number, A, or Q: " choice

  case "${choice}" in
    [Qq])
      echo "Done."
      exit 0
      ;;
    [Aa])
      for f in "${files[@]}"; do
        convert_one "${f}" 1
      done
      echo
      echo "All ${#files[@]} image(s) converted to src/assets/frames/."
      ;;
    *)
      if [[ "${choice}" =~ ^[0-9]+$ ]] && (( choice >= 1 && choice <= ${#files[@]} )); then
        convert_one "${files[$((choice - 1))]}" 0
      else
        echo "Invalid selection: '${choice}'"
      fi
      ;;
  esac
done
