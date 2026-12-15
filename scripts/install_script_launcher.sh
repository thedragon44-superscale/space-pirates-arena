#!/usr/bin/env bash
# ============================================================================
# Installs a reusable ".sh Script Picker" desktop launcher:
#   1. ~/.local/bin/run-sh-picker
#   2. <Desktop>/Run Script Here.desktop (portable: copy into any folder)
#   3. ~/.local/share/nautilus/scripts/Run .sh Script (if Nautilus is installed)
# ============================================================================
set -euo pipefail

BIN_DIR="$HOME/.local/bin"
PICKER_PATH="$BIN_DIR/run-sh-picker"

if command -v xdg-user-dir >/dev/null 2>&1; then
  DESKTOP_DIR="$(xdg-user-dir DESKTOP)"
else
  DESKTOP_DIR="$HOME/Desktop"
fi
DESKTOP_FILE="$DESKTOP_DIR/Run Script Here.desktop"

mkdir -p "$BIN_DIR" "$DESKTOP_DIR"

cat <<'EOF' > "$PICKER_PATH"
#!/usr/bin/env bash
# Reload once under login+interactive bash so PATH (nvm, go, ~/.local/bin, etc.) is loaded
if [[ -z "${RUN_SH_PICKER_ENV_LOADED:-}" ]]; then
  export RUN_SH_PICKER_ENV_LOADED=1
  exec bash -lic 'exec "$@"' _ "$0" "$@"
fi

pause_and_exit() {
  local code="${1:-0}"
  echo ""
  echo "----------------------------------------"
  echo "Finished (exit code: $code)"
  read -rp "Press Enter to close..." _
  exit "$code"
}

target="${1:-}"
if [[ "$target" == file://* ]]; then
  target="${target#file://}"
  target="${target//\\/\\\\}"
  printf -v target '%b' "${target//%/\\x}"
fi

if [[ -n "$target" && -d "$target" ]]; then
  WORK_DIR="$(cd -- "$target" && pwd)"
elif [[ -n "$target" && -e "$target" ]]; then
  WORK_DIR="$(cd -- "$(dirname -- "$target")" && pwd)"
else
  WORK_DIR="$PWD"
fi

cd -- "$WORK_DIR" || pause_and_exit 1

shopt -s nullglob
scripts=( *.sh )
shopt -u nullglob

echo "Folder: $WORK_DIR"
echo ""

if (( ${#scripts[@]} == 0 )); then
  echo "No .sh scripts found in this folder."
  pause_and_exit 1
fi

PS3=$'\nSelect a script to run (number, or q to quit): '
select chosen in "${scripts[@]}"; do
  if [[ "${REPLY,,}" == "q" ]]; then
    exit 0
  fi
  if [[ -n "${chosen:-}" ]]; then
    break
  fi
  echo "Invalid selection."
done

extract_flags() {
  local script_file="$1"
  awk '
  {
    lines[NR] = $0
  }
  END {
    count = 0
    # Pass 1: Usage / help lines (indented flag, >=2 spaces, description)
    for (i = 1; i <= NR; i++) {
      line = lines[i]
      if (line !~ /^[ \t]+--?[A-Za-z0-9]/) continue
      if (line ~ /\\[ \t]*$/ || line ~ /^[ \t]*--[ \t]/) continue

      sub(/^[ \t]+/, "", line)
      if (!match(line, /  +/)) continue
      spec = substr(line, 1, RSTART - 1)
      desc = substr(line, RSTART + RLENGTH)
      sub(/[ \t]+$/, "", desc)
      if (desc == "" || spec ~ /[)*$|;"\047]/) continue

      flag = ""
      hint = ""
      s = spec
      if (match(s, /--[A-Za-z0-9][A-Za-z0-9_-]*/)) {
        flag = substr(s, RSTART, RLENGTH)
        rest = substr(s, RSTART + RLENGTH)
      } else if (match(s, /^-[A-Za-z0-9]/)) {
        flag = substr(s, RSTART, RLENGTH)
        rest = substr(s, RSTART + RLENGTH)
      } else {
        continue
      }

      sub(/^[ \t=]+/, "", rest)
      if (rest != "" && rest !~ /^--/ && rest !~ /^-[A-Za-z0-9]/) {
        hint = rest
      }

      if (flag != "" && !(flag in seen)) {
        seen[flag] = 1
        count++
        flags[count] = flag
        hints[count] = hint
        descs[count] = desc
      }
    }

    # Pass 2 fallback: case arms & getopts if no help block was found
    if (count == 0) {
      for (i = 1; i <= NR; i++) {
        line = lines[i]
        if (line ~ /^[ \t]*(-[A-Za-z0-9]|--[A-Za-z0-9][A-Za-z0-9_-]*)([ \t]*\|[ \t]*(-[A-Za-z0-9]|--[A-Za-z0-9][A-Za-z0-9_-]*))*(=[*])?[ \t]*\)/) {
          s = line
          sub(/^[ \t]+/, "", s)
          sub(/\).*$/, "", s)
          has_eq = (s ~ /=\*$/)
          sub(/=\*$/, "", s)
          flag = ""
          if (match(s, /--[A-Za-z0-9][A-Za-z0-9_-]*/)) {
            flag = substr(s, RSTART, RLENGTH)
          } else if (match(s, /-[A-Za-z0-9]/)) {
            flag = substr(s, RSTART, RLENGTH)
          }
          if (flag == "") continue
          hint = has_eq ? "<value>" : ""
          if (hint == "") {
            for (j = i + 1; j <= i + 8 && j <= NR; j++) {
              if (lines[j] ~ /;;/) break
              if (lines[j] ~ /shift[ \t]+2/) {
                hint = "<value>"
                break
              }
            }
          }
          if (!(flag in seen)) {
            seen[flag] = count + 1
            count++
            flags[count] = flag
            hints[count] = hint
            descs[count] = ""
          } else if (hint != "" && hints[seen[flag]] == "") {
            hints[seen[flag]] = hint
          }
        }
        if (match(line, /getopts[ \t]+["\047][^"\047]+["\047]/)) {
          g = substr(line, RSTART, RLENGTH)
          sub(/^getopts[ \t]+["\047]/, "", g)
          sub(/["\047]$/, "", g)
          sub(/^:/, "", g)
          n = length(g)
          for (k = 1; k <= n; k++) {
            ch = substr(g, k, 1)
            if (ch == ":") continue
            flag = "-" ch
            hint = (k < n && substr(g, k + 1, 1) == ":") ? "<value>" : ""
            if (!(flag in seen)) {
              seen[flag] = count + 1
              count++
              flags[count] = flag
              hints[count] = hint
              descs[count] = ""
            }
          }
        }
      }
    }

    for (i = 1; i <= count; i++) {
      printf "%s\037%s\037%s\n", flags[i], hints[i], descs[i]
    }
  }' "$script_file"
}

flag_names=()
flag_hints=()
flag_descs=()
flag_selected=()
flag_values=()

while IFS=$'\x1f' read -r fname fhint fdesc; do
  [[ -z "$fname" ]] && continue
  flag_names+=( "$fname" )
  flag_hints+=( "$fhint" )
  flag_descs+=( "$fdesc" )
  flag_selected+=( 0 )
  flag_values+=( "" )
done < <(extract_flags "$WORK_DIR/$chosen")

extra_args=()
custom_args=()

if (( ${#flag_names[@]} == 0 )); then
  echo ""
  echo "No flags detected in $chosen."
else
  while true; do
    echo ""
    echo "Available flags for $chosen:"
    for (( idx = 0; idx < ${#flag_names[@]}; idx++ )); do
      mark=" "
      label="${flag_names[idx]}"
      if [[ -n "${flag_hints[idx]}" ]]; then
        if (( flag_selected[idx] == 1 )); then
          label="${label} ${flag_values[idx]}"
        else
          label="${label} ${flag_hints[idx]}"
        fi
      fi
      if (( flag_selected[idx] == 1 )); then
        mark="x"
      fi
      if [[ -n "${flag_descs[idx]}" ]]; then
        printf "  [%s] %2d) %-24s %s\n" "$mark" "$((idx + 1))" "$label" "${flag_descs[idx]}"
      else
        printf "  [%s] %2d) %s\n" "$mark" "$((idx + 1))" "$label"
      fi
    done

    extra_args=()
    for (( idx = 0; idx < ${#flag_names[@]}; idx++ )); do
      if (( flag_selected[idx] == 1 )); then
        extra_args+=( "${flag_names[idx]}" )
        if [[ -n "${flag_hints[idx]}" ]]; then
          extra_args+=( "${flag_values[idx]}" )
        fi
      fi
    done
    if (( ${#custom_args[@]} > 0 )); then
      extra_args+=( "${custom_args[@]}" )
    fi

    echo ""
    if (( ${#extra_args[@]} > 0 )); then
      echo "Preview: ./$chosen ${extra_args[*]}"
    else
      echo "Preview: ./$chosen (no flags)"
    fi

    read -rp "Toggle number(s) (e.g. 1 4), 'c' custom args, 'q' quit, or Enter to run: " input
    if [[ -z "$input" ]]; then
      break
    fi
    if [[ "${input,,}" == "q" ]]; then
      exit 0
    fi
    if [[ "${input,,}" == "c" ]]; then
      custom_args=()
      read -ra custom_args -p "Custom arguments (Enter to clear): "
      continue
    fi

    # Allow space or comma separated selections
    input="${input//,/ }"
    for tok in $input; do
      if [[ "$tok" =~ ^[0-9]+$ ]] && (( tok >= 1 && tok <= ${#flag_names[@]} )); then
        idx=$((tok - 1))
        if (( flag_selected[idx] == 1 )); then
          flag_selected[idx]=0
          flag_values[idx]=""
        else
          if [[ -n "${flag_hints[idx]}" ]]; then
            read -rp "Value for ${flag_names[idx]} ${flag_hints[idx]}: " val
            if [[ -n "$val" ]]; then
              flag_selected[idx]=1
              flag_values[idx]="$val"
            else
              echo "Skipped ${flag_names[idx]} (no value entered)."
            fi
          else
            flag_selected[idx]=1
          fi
        fi
      else
        echo "Ignored invalid option: $tok"
      fi
    done
  done
fi

chmod +x -- "$WORK_DIR/$chosen"

echo ""
if (( ${#extra_args[@]} > 0 )); then
  echo ">>> Running: $WORK_DIR/$chosen ${extra_args[*]}"
else
  echo ">>> Running: $WORK_DIR/$chosen"
fi
echo "----------------------------------------"

if [[ "$(head -c 2 -- "$WORK_DIR/$chosen")" == "#!" ]]; then
  if (( ${#extra_args[@]} > 0 )); then
    "$WORK_DIR/$chosen" "${extra_args[@]}"
  else
    "$WORK_DIR/$chosen"
  fi
  exit_code=$?
else
  if (( ${#extra_args[@]} > 0 )); then
    bash -- "$WORK_DIR/$chosen" "${extra_args[@]}"
  else
    bash -- "$WORK_DIR/$chosen"
  fi
  exit_code=$?
fi

pause_and_exit "$exit_code"
EOF

chmod +x "$PICKER_PATH"

cat <<EOF > "$DESKTOP_FILE"
[Desktop Entry]
Version=1.0
Type=Application
Name=Run Script Here
Comment=Pick any .sh script in this folder, make it executable, and run it
Exec=${PICKER_PATH} %k
Icon=utilities-terminal
Terminal=true
Categories=Utility;Development;
EOF

chmod +x "$DESKTOP_FILE"
if command -v gio >/dev/null 2>&1; then
  gio set "$DESKTOP_FILE" metadata::trusted true 2>/dev/null || true
fi

echo "Installed helper:   $PICKER_PATH"
echo "Installed launcher: $DESKTOP_FILE"

if command -v nautilus >/dev/null 2>&1; then
  NAUTILUS_DIR="$HOME/.local/share/nautilus/scripts"
  NAUTILUS_SCRIPT="$NAUTILUS_DIR/Run .sh Script"
  mkdir -p "$NAUTILUS_DIR"

  cat <<EOF > "$NAUTILUS_SCRIPT"
#!/usr/bin/env bash
TARGET="\${NAUTILUS_SCRIPT_CURRENT_URI:-\$PWD}"
if command -v gnome-terminal >/dev/null 2>&1; then
  exec gnome-terminal -- "${PICKER_PATH}" "\$TARGET"
elif command -v ptyxis >/dev/null 2>&1; then
  exec ptyxis -- "${PICKER_PATH}" "\$TARGET"
elif command -v kgx >/dev/null 2>&1; then
  exec kgx -- "${PICKER_PATH}" "\$TARGET"
elif command -v x-terminal-emulator >/dev/null 2>&1; then
  exec x-terminal-emulator -e "${PICKER_PATH}" "\$TARGET"
else
  exec "${PICKER_PATH}" "\$TARGET"
fi
EOF

  chmod +x "$NAUTILUS_SCRIPT"
  echo "Installed Nautilus right-click script: $NAUTILUS_SCRIPT"
fi

echo ""
echo "Done. Copy '$DESKTOP_FILE' into any folder and double-click it to run .sh scripts there."
echo "(On GNOME Desktop, right-click the icon once and select 'Allow Launching' if prompted.)"
