package auth

import (
	crand "crypto/rand"
	"errors"
	"math/big"
	"strings"

	"space-pirates-arena-server/internal/models"
)

const (
	upperAll   = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	upperClear = "ABCDEFGHJKLMNPQRSTUVWXYZ" // omits I, O
	lowerAll   = "abcdefghijklmnopqrstuvwxyz"
	lowerClear = "abcdefghijkmnopqrstuvwxyz" // omits l
	digitAll   = "0123456789"
	digitClear = "23456789" // omits 0, 1
)

var (
	ErrEmptyPasswordAlphabet = errors.New("password schema must enable at least one character set")
	ErrInvalidPasswordSchema = errors.New("invalid password schema")
)

// NormalizePasswordSchema clamps and sanitizes a PasswordSchema before persistence or generation.
func NormalizePasswordSchema(s models.PasswordSchema) models.PasswordSchema {
	def := models.DefaultPasswordSchema()
	if s.Length < 8 {
		s.Length = def.Length
	} else if s.Length > 64 {
		s.Length = 64
	}
	if s.GroupSize < 0 {
		s.GroupSize = 0
	} else if s.GroupSize > 16 {
		s.GroupSize = 16
	}
	if len(s.GroupSeparator) > 4 {
		s.GroupSeparator = s.GroupSeparator[:4]
	}
	if len(s.Prefix) > 24 {
		s.Prefix = s.Prefix[:24]
	}
	if len(s.CustomPattern) > 80 {
		s.CustomPattern = s.CustomPattern[:80]
	}
	s.Symbols = sanitizeSymbolSet(s.Symbols)
	if s.Symbols == "" {
		s.Symbols = def.Symbols
	}
	// Guarantee at least one character class is enabled if not using a custom pattern
	if strings.TrimSpace(s.CustomPattern) == "" &&
		!s.IncludeUppercase && !s.IncludeLowercase && !s.IncludeDigits && !s.IncludeSymbols {
		s.IncludeUppercase = true
		s.IncludeLowercase = true
		s.IncludeDigits = true
	}
	return s
}

func sanitizeSymbolSet(raw string) string {
	var sb strings.Builder
	seen := make(map[rune]bool)
	for _, r := range raw {
		if r <= 0x20 || r >= 0x7f {
			continue
		}
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			continue
		}
		if !seen[r] {
			seen[r] = true
			sb.WriteRune(r)
		}
	}
	return sb.String()
}

func pickCryptoByte(alphabet string) (byte, error) {
	if len(alphabet) == 0 {
		return 0, ErrEmptyPasswordAlphabet
	}
	n, err := crand.Int(crand.Reader, big.NewInt(int64(len(alphabet))))
	if err != nil {
		return 0, err
	}
	return alphabet[n.Int64()], nil
}

// GeneratePasswordFromSchema generates a cryptographically random password using crypto/rand
// according to the PostgreSQL-configured PasswordSchema.
//
// Supported CustomPattern tokens (when CustomPattern is non-empty):
//   - U : random uppercase letter
//   - L : random lowercase letter
//   - d : random digit
//   - S : random symbol from schema.Symbols
//   - A : random alphanumeric character
//   - any other character : emitted verbatim (e.g. '-', '_', or literal prefix)
func GeneratePasswordFromSchema(raw models.PasswordSchema) (string, error) {
	s := NormalizePasswordSchema(raw)

	upper := upperAll
	lower := lowerAll
	digits := digitAll
	if s.ExcludeAmbiguous {
		upper = upperClear
		lower = lowerClear
		digits = digitClear
	}
	alphaNum := upper + lower + digits
	symbols := s.Symbols

	// Mode 1: Explicit CustomPattern template
	if pat := strings.TrimSpace(s.CustomPattern); pat != "" {
		var sb strings.Builder
		sb.Grow(len(s.Prefix) + len(pat))
		sb.WriteString(s.Prefix)
		randomCount := 0
		for i := 0; i < len(pat); i++ {
			ch := pat[i]
			switch ch {
			case 'U':
				b, err := pickCryptoByte(upper)
				if err != nil {
					return "", err
				}
				sb.WriteByte(b)
				randomCount++
			case 'L':
				b, err := pickCryptoByte(lower)
				if err != nil {
					return "", err
				}
				sb.WriteByte(b)
				randomCount++
			case 'd':
				b, err := pickCryptoByte(digits)
				if err != nil {
					return "", err
				}
				sb.WriteByte(b)
				randomCount++
			case 'S':
				b, err := pickCryptoByte(symbols)
				if err != nil {
					return "", err
				}
				sb.WriteByte(b)
				randomCount++
			case 'A':
				b, err := pickCryptoByte(alphaNum)
				if err != nil {
					return "", err
				}
				sb.WriteByte(b)
				randomCount++
			default:
				sb.WriteByte(ch)
			}
		}
		if randomCount < 4 {
			return "", errors.New("customPattern must include at least 4 random tokens (U, L, d, S, A)")
		}
		return sb.String(), nil
	}

	// Mode 2: Length + enabled character classes (guarantees >= 1 character from each enabled class)
	classes := make([]string, 0, 4)
	if s.IncludeUppercase {
		classes = append(classes, upper)
	}
	if s.IncludeLowercase {
		classes = append(classes, lower)
	}
	if s.IncludeDigits {
		classes = append(classes, digits)
	}
	if s.IncludeSymbols && len(symbols) > 0 {
		classes = append(classes, symbols)
	}
	if len(classes) == 0 {
		return "", ErrEmptyPasswordAlphabet
	}

	fullAlphabet := strings.Join(classes, "")
	buf := make([]byte, s.Length)

	idx := 0
	for _, cls := range classes {
		if idx >= len(buf) {
			break
		}
		b, err := pickCryptoByte(cls)
		if err != nil {
			return "", err
		}
		buf[idx] = b
		idx++
	}
	for ; idx < len(buf); idx++ {
		b, err := pickCryptoByte(fullAlphabet)
		if err != nil {
			return "", err
		}
		buf[idx] = b
	}

	// Cryptographic Fisher-Yates shuffle
	for i := len(buf) - 1; i > 0; i-- {
		jBig, err := crand.Int(crand.Reader, big.NewInt(int64(i+1)))
		if err != nil {
			return "", err
		}
		j := int(jBig.Int64())
		buf[i], buf[j] = buf[j], buf[i]
	}

	var sb strings.Builder
	sb.WriteString(s.Prefix)
	if s.GroupSize > 0 && s.GroupSeparator != "" {
		for i, ch := range buf {
			if i > 0 && i%s.GroupSize == 0 {
				sb.WriteString(s.GroupSeparator)
			}
			sb.WriteByte(ch)
		}
	} else {
		sb.Write(buf)
	}
	return sb.String(), nil
}
