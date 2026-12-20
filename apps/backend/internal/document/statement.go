package document

import (
	"bytes"
	"fmt"
	"io"
	"math/big"
	"strconv"
	"strings"
	"time"

	"github.com/forwend/forwend/apps/backend/internal/profile"
)

type StatementLine struct {
	At       time.Time
	What     string // the invoice's number and client, or Income
	ChainID  uint64
	Amount   string // in its token, such as 1,250.00 USDC
	USDCents *big.Int
	Other    *big.Int // records currency, minor units; nil without a rate
	TxHash   string   // "" for a line of several payments
	Payments int      // over 1: AI agent payments of one day, network and token, listed in the CSV
}

// Statement is a profile's income for the UTC days From to To, both included, oldest first.
type Statement struct {
	Holder       profile.Issuer
	From, To     time.Time
	Issued       time.Time
	Currency     string // records currency, "" for none
	Decimals     int
	Test         bool // testnet money
	Lines        []StatementLine
	Unclassified int // payments the statement leaves out
}

func StatementPDF(s Statement) ([]byte, error) {
	var b bytes.Buffer
	if err := WriteStatementPDF(&b, s); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

func WriteStatementPDF(w io.Writer, s Statement) error {
	period := s.From.Format(time.DateOnly) + " to " + s.To.Format(time.DateOnly)
	d := open("Statement", period, bmp(s.Holder.Name), s.Issued, nil, s.Test, "")
	d.Ln(4)
	d.rule()
	d.Ln(6)
	if s.Test {
		d.testnet()
	}
	tax := ""
	if s.Holder.TaxID != "" {
		tax = "Tax ID " + s.Holder.TaxID
	}
	bottom := d.party(margin, d.GetY(), "Account holder", s.Holder.Name, s.Holder.Address, s.Holder.Country, tax,
		s.Holder.Email)
	d.SetXY(margin, bottom+6)
	d.facts([2]string{"Issued", stamp(s.Issued)}, [2]string{"Payments", strconv.Itoa(len(s.Lines))},
		[2]string{"Records currency", s.Currency})

	d.heading("Income")
	other := s.Currency != ""
	cols := []float64{32, 104, 34}
	heads := []string{"Date (UTC)", "Description", "USD"}
	if other {
		cols = []float64{32, 70, 34, 34}
		heads = append(heads, s.Currency)
	}
	const pad, rowHeight = 2.0, 3*lineHeight + 3
	var curFamily, curStyle string
	var curSize float64
	setFont := func(family, style string, size float64) {
		if family == curFamily && style == curStyle {
			if size != curSize {
				d.SetFontSize(size)
				curSize = size
			}
			return
		}
		d.SetFont(family, style, size)
		curFamily, curStyle, curSize = family, style, size
	}
	// A number too wide for its column shrinks; it is never cut.
	row := func(cells []string, style string, y float64) {
		x := margin
		for i, c := range cells {
			align, w := "L", cols[i]-2*pad
			if i >= 2 {
				align = "R"
			}
			setFont(font, style, 9.5)
			for size := 9.0; d.GetStringWidth(c) > w && size >= 6; size -= 0.5 {
				d.SetFontSize(size)
				curSize = size
			}
			d.SetXY(x+pad, y)
			d.CellFormat(w, lineHeight, c, "", 0, align, false, 0, "")
			x += cols[i]
		}
	}
	header := func() {
		d.color(surface)
		d.text(muted)
		y := d.GetY()
		d.Rect(margin, y, width, 7, "F")
		// AddPage runs the footer, which changes fpdf's font state, so set it unconditionally here.
		d.SetFont(font, "B", 8.5)
		curFamily, curStyle, curSize = font, "B", 8.5
		x := margin
		for i, h := range heads {
			align := "L"
			if i >= 2 {
				align = "R"
			}
			d.SetXY(x+pad, y+1)
			d.CellFormat(cols[i]-2*pad, lineHeight, h, "", 0, align, false, 0, "")
			x += cols[i]
		}
		d.SetY(y + 9)
	}
	d.pageFor(9 + rowHeight)
	header()

	usd, total := new(big.Int), new(big.Int)
	complete := true
	for _, l := range s.Lines {
		if d.GetY()+rowHeight > pageHeight-margin {
			d.AddPage()
			header()
		}
		y := d.GetY()
		d.text(ink)
		setFont(font, "", 9.5)
		cells := []string{l.At.UTC().Format("2006-01-02 15:04"), d.fit(l.What, cols[1]-2*pad, 1)[0],
			plain(l.USDCents, 2)}
		usd.Add(usd, l.USDCents)
		if other {
			value := "no rate"
			if l.Other != nil {
				value = plain(l.Other, s.Decimals)
				total.Add(total, l.Other)
			} else {
				complete = false
			}
			cells = append(cells, value)
		}
		row(cells, "", y)
		d.text(muted)
		setFont(font, "", 8.5)
		d.SetXY(margin+cols[0]+pad, y+lineHeight)
		d.CellFormat(width-cols[0]-2*pad, lineHeight, l.Amount+" on "+NetworkName(l.ChainID), "", 0, "L", false, 0, "")
		d.SetXY(margin+cols[0]+pad, y+2*lineHeight)
		if l.Payments > 1 {
			d.CellFormat(width-cols[0]-2*pad, lineHeight, strconv.Itoa(l.Payments)+" transactions, each in the CSV export",
				"", 0, "L", false, 0, "")
		} else {
			setFont(mono, "", 7)
			link := TxURL(l.ChainID, l.TxHash)
			if link != "" {
				d.text(accent)
			}
			d.CellFormat(width-cols[0]-2*pad, lineHeight, l.TxHash, "", 0, "L", false, 0, link)
		}
		d.SetY(y + rowHeight)
	}
	if d.GetY()+2+lineHeight+2 > pageHeight-margin {
		d.AddPage()
		header()
	}
	d.rule()
	d.Ln(2)
	cells := []string{"", "Total", plain(usd, 2)}
	if other {
		value := "—"
		if complete {
			value = plain(total, s.Decimals)
		}
		cells = append(cells, value)
	}
	d.text(ink)
	row(cells, "B", d.GetY())
	d.Ln(lineHeight + 6)

	var notes []string
	if other && !complete {
		notes = append(notes, "A payment without an ECB rate for its day has no "+s.Currency+" value, so the "+
			s.Currency+" total is left out.")
	}
	switch {
	case s.Unclassified == 1:
		notes = append(notes, "1 payment in is unclassified and not listed: label it on Transactions to include it.")
	case s.Unclassified > 1:
		notes = append(notes, strconv.Itoa(s.Unclassified)+" payments in are unclassified and not listed: label "+
			"them on Transactions to include them.")
	}
	notes = append(notes, "Income is confirmed money in that paid an invoice, a checkout or an AI agent's request, or "+
		"that the account holder labelled income. AI agent payments are one line per day, network and token. A PDF can "+
		"be edited: each transaction can be checked on its network's explorer.")
	d.SetFont(font, "", 9.5)
	d.pageFor(3*lineHeight + float64(len(d.fit(notes[0], width, 6)))*lineHeight)
	d.heading("Notes")
	d.SetFont(font, "", 9.5)
	d.text(muted)
	for _, n := range notes {
		lines := d.fit(n, width, 6)
		d.pageFor(float64(len(lines)) * lineHeight)
		for _, l := range lines {
			d.CellFormat(width, lineHeight, l, "", 1, "L", false, 0, "")
		}
		d.Ln(1)
	}
	d.text(ink)
	if err := d.Output(w); err != nil {
		return fmt.Errorf("render PDF: %w", err)
	}
	return nil
}

func plain(minor *big.Int, decimals int) string {
	return strings.TrimSuffix(Amount(minor, decimals, ""), " ")
}
