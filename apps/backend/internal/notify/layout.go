package notify

import (
	"bytes"
	"cmp"
	_ "embed"
	"html/template"
	"regexp"
	"strings"

	"github.com/forwend/forwend/apps/backend/internal/email"
)

// Site's WebURL is the web app's origin; an empty PostalAddress or Support is left out of the footer.
type Site struct {
	WebURL, PostalAddress, Support string
}

//go:embed layout.html.tmpl
var layoutHTML string

// html/template escapes every value, so a name the invoice's creator typed can't inject markup.
var layout = template.Must(template.New("email").Funcs(template.FuncMap{"keep": keep}).Parse(layoutHTML))

// header is the landscape with the logo on it, 1200x300 shown at 600x150. Outlook doesn't show WebP, so it is a JPEG.
const header = "/email/header.jpg"

// together finds an invoice number, a date ("30 Nov 2026") and an amount ("1,250.00 USDC").
var together = regexp.MustCompile(`INV-\d+|\d{1,2} [A-Z][a-z]{2} \d{4}|\d[\d,]*(?:\.\d+)? [A-Z][A-Z0-9]*`)

// keep escapes s and stops a narrow screen from splitting an invoice number, a date or an amount.
func keep(s string) template.HTML {
	return template.HTML(together.ReplaceAllStringFunc(template.HTMLEscapeString(s), func(m string) string {
		if strings.HasPrefix(m, "INV-") {
			return `<span style="white-space:nowrap">` + m + `</span>`
		}
		return strings.ReplaceAll(m, " ", "&nbsp;")
	}))
}

type row struct{ Label, Value, Href string }

type button struct{ Label, URL string }

type view struct {
	Subject, Preheader string
	TestMode           string // shown first on test-mode emails
	Name               string // the reader's, for "Hi <name>,"; "" greets "Hi there,"
	Lead               []string
	Amount             string // shown large after the first paragraph
	Details            []row
	Note               string
	Button, Link       button // Link is optional, a plain link under the button
	Reason, Settings   string
	ReplyTo            string // "" = Forwend's From address
	Stop, Unsubscribe  string // reminders stop page; RFC 8058 one-click URL
}

func render(site Site, v view) (string, error) {
	var b bytes.Buffer
	data := struct {
		view
		Site, Header, Support, Postal string
	}{v, site.WebURL, site.WebURL + header, site.Support, site.PostalAddress}
	err := layout.Execute(&b, data)
	return b.String(), err
}

func message(site Site, v view) (email.Message, error) {
	html, err := render(site, v)
	if err != nil {
		return email.Message{}, err
	}
	var text string
	if v.TestMode != "" {
		text = v.TestMode + "\n\n"
	}
	text += "Hi " + cmp.Or(v.Name, "there") + ",\n\n" + v.Lead[0] + "\n"
	if v.Amount != "" {
		text += v.Amount + "\n"
	}
	for _, p := range v.Lead[1:] {
		text += "\n" + p + "\n"
	}
	if len(v.Details) > 0 {
		for _, d := range v.Details {
			value := d.Value
			if d.Href != "" {
				value = d.Href
			}
			text += "\n" + d.Label + ": " + value
		}
		text += "\n"
	}
	if v.Note != "" {
		text += "\n" + v.Note + "\n"
	}
	text += "\n" + v.Button.Label + ": " + v.Button.URL
	if v.Link.URL != "" {
		text += "\n" + v.Link.Label + ": " + v.Link.URL
	}
	text += "\n\nBest,\nThe Forwend team\n\n"
	if site.Support != "" {
		text += "Any questions? Contact " + site.Support + "\n"
	}
	text += v.Reason
	if v.Settings != "" {
		text += " Email settings: " + v.Settings
	}
	if v.Stop != "" {
		text += " Stop reminders: " + v.Stop
	}
	text += "\nForwend: " + site.WebURL + "\n"
	if site.PostalAddress != "" {
		text += site.PostalAddress + "\n"
	}
	return email.Message{Subject: v.Subject, Text: text, HTML: html, ReplyTo: v.ReplyTo, Unsubscribe: v.Unsubscribe}, nil
}
