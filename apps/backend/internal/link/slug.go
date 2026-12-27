package link

import (
	"crypto/rand"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

const minSlug, maxSlug = 3, 40

var slugPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// Words a payer would read as Forwend speaking, not the owner.
var reservedSlugs = []string{"account", "admin", "billing", "checkout", "help", "login", "official", "refund", "refunds",
	"security", "signin", "support", "verify", "wallet"}

// asRead gives slugs that look alike one spelling: for-wend, f0rw3nd and forvvend all read as forwend.
var asRead = strings.NewReplacer("-", "", "vv", "w", "0", "o", "3", "e", "5", "s", "1", "l", "i", "l")

func validSlug(slug string) bool {
	return len(slug) >= minSlug && len(slug) <= maxSlug && slugPattern.MatchString(slug)
}

func checkSlug(slug string) error {
	if !validSlug(slug) {
		return fmt.Errorf("%w: slug must be %d to %d lowercase letters, digits and single hyphens between them", ErrInvalid,
			minSlug, maxSlug)
	}
	read := asRead.Replace(slug)
	reserved := func(word string) bool { return asRead.Replace(word) == read }
	if slices.ContainsFunc(reservedSlugs, reserved) || strings.Contains(read, "forwend") {
		return fmt.Errorf("%w: slug is reserved", ErrInvalid)
	}
	return nil
}

// newSlug is 12 random lowercase letters and digits: 60 bits, so a link can't be guessed.
func newSlug() string {
	return strings.ToLower(rand.Text()[:12])
}
