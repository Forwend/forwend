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
	Holder   profile.Issuer
	From, To time.Time
	Issued   time.Time
	Currency string // records currency, "" for none
	Decimals int
	Test     bool // testnet money
	Lines    []StatementLine
	LeftOut  int // payments in the statement leaves out
}

func StatementPDF(s Statement) ([]byte, error) {
	var b bytes.Buffer
	if err := WriteStatementPDF(&b, s); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

func WriteStatementPDF(w io.Writer, s Statement) error {
	period := day(s.From)
	if !s.To.Equal(s.From) {
		period += " to " + day(s.To)
	}
	d := open("Income statement", period, bmp(s.Holder.Name), s.Issued, nil, s.Test, "")
	d.Ln(4)
	d.SetDrawColor(accent[0], accent[1], accent[2])
	d.SetLineWidth(0.55)
	d.Line(margin, d.GetY(), margin+width, d.GetY())
	d.Ln(7)

	all, months := s.sums()
	top := d.GetY()
	tax := ""
	if s.Holder.TaxID != "" {
		tax = "Tax ID " + s.Holder.TaxID
	}
	left := d.party(margin, top, "Account holder", s.Holder.Name, s.Holder.Address, s.Holder.Country, tax, s.Holder.Email)
	d.SetXY(margin, max(left, d.figure(top, all, s))+7)
	facts := [][2]string{{"Payments", strconv.Itoa(all.payments)}, {"Issued", stamp(s.Issued)}}
	if s.Currency != "" {
		facts = append(facts, [2]string{"Exchange rates", "ECB reference rate of each payment's day"})
	}
	d.facts(facts...)
	if len(months) > 1 {
		d.months(months, s)
	}
	d.lines(all, s)
	d.statementNotes(all, s)
	if err := d.Output(w); err != nil {
		return fmt.Errorf("render PDF: %w", err)
	}
	return nil
}

// sum adds rounded lines, so a reader who adds the printed figures gets the printed total.
type sum struct {
	month    time.Time
	payments int
	usd      *big.Int
	other    *big.Int // nil once a line has no rate
}

func (s Statement) sums() (sum, []sum) {
	empty := func(month time.Time) sum { return sum{month: month, usd: new(big.Int), other: new(big.Int)} }
	add := func(to *sum, l StatementLine) {
		to.payments += max(l.Payments, 1)
		to.usd.Add(to.usd, l.USDCents)
		if l.Other == nil {
			to.other = nil
		} else if to.other != nil {
			to.other.Add(to.other, l.Other)
		}
	}
	all := empty(time.Time{})
	var months []sum
	for _, l := range s.Lines {
		add(&all, l)
		at := l.At.UTC()
		month := time.Date(at.Year(), at.Month(), 1, 0, 0, 0, 0, time.UTC)
		if len(months) == 0 {
			months = append(months, empty(month))
		}
		// A month without income is a row too: a gap must show.
		for last := months[len(months)-1].month; last.Before(month); {
			last = last.AddDate(0, 1, 0)
			months = append(months, empty(last))
		}
		add(&months[len(months)-1], l)
	}
	return all, months
}

func (s Statement) otherText(n *big.Int, missing string) string {
	if n == nil {
		return missing
	}
	return plain(n, s.Decimals)
}

// figure draws the total at the right of the account holder and returns its bottom.
func (d doc) figure(top float64, all sum, s Statement) float64 {
	x := margin + splitLeft
	d.SetXY(x, top)
	d.text(subtle)
	d.SetFont(font, "B", 7.5)
	d.CellFormat(splitRight, lineHeight, "Total income", "", 0, "R", false, 0, "")
	total := plain(all.usd, 2) + " USD"
	size := 20.0
	d.SetFont(font, "B", size)
	for size > 8 && d.GetStringWidth(total) > splitRight {
		size--
		d.SetFontSize(size)
	}
	d.text(ink)
	d.SetXY(x, top+lineHeight+0.5)
	d.CellFormat(splitRight, 9, total, "", 0, "R", false, 0, "")
	bottom := top + lineHeight + 9.5
	if s.Currency != "" && all.other != nil {
		d.SetFont(font, "", 9.5)
		d.text(muted)
		d.SetXY(x, bottom)
		d.CellFormat(splitRight, lineHeight, plain(all.other, s.Decimals)+" "+s.Currency, "", 0, "R", false, 0, "")
		bottom += lineHeight
	}
	d.text(ink)
	return bottom
}

func (d doc) months(months []sum, s Statement) {
	t := table{d: d, cols: []float64{52, 40, 78}, heads: []string{"Month", "Payments", "USD"}, right: 1}
	if s.Currency != "" {
		t.cols, t.heads = []float64{52, 30, 42, 46}, append(t.heads, s.Currency)
	}
	d.pageFor(lineHeight + 1 + headerHeight + 2*(rowLine+2*rowPad))
	d.heading("Income by month")
	t.header()
	for i, m := range months {
		page := d.PageNo()
		t.room(rowLine + 2*rowPad)
		if i > 0 && d.PageNo() == page {
			d.hairline(faint)
		}
		cells := []string{m.month.Format("January 2006"), strconv.Itoa(m.payments), plain(m.usd, 2)}
		if s.Currency != "" {
			cells = append(cells, s.otherText(m.other, "no rate"))
		}
		top := d.GetY() + rowPad
		t.figures(cells, "", top)
		d.SetY(top + rowLine + rowPad)
	}
	d.hairline(line)
	d.Ln(7)
}

// lines lists every payment, then the total; a page never starts with the total alone.
func (d doc) lines(all sum, s Statement) {
	t := table{d: d, cols: []float64{25, 74, 41, 30}, heads: []string{"Date (UTC)", "Description", "Received", "USD"}, right: 2}
	if s.Currency != "" {
		t.cols, t.heads = []float64{25, 58, 34, 25, 28}, append(t.heads, s.Currency)
	}
	if len(s.Lines) == 0 {
		d.heading("Payments")
		d.SetFont(font, "", 9.5)
		d.CellFormat(width, lineHeight, "No income in this period.", "", 1, "L", false, 0, "")
		d.Ln(6)
		return
	}
	const rowHeight = 2*rowLine + 2*rowPad
	const totalHeight = lineHeight + 4
	d.pageFor(lineHeight + 1 + headerHeight + rowHeight + totalHeight)
	d.heading("Payments")
	t.header()
	for i, l := range s.Lines {
		need := rowHeight
		if i == len(s.Lines)-1 {
			need += totalHeight
		}
		page := d.PageNo()
		t.room(need)
		if i > 0 && d.PageNo() == page {
			d.hairline(faint)
		}
		top := d.GetY() + rowPad
		d.SetFont(font, "", 9.5)
		at := l.At.UTC()
		cells := []string{day(at), d.fit(l.What, t.w(1), 1)[0], l.Amount, plain(l.USDCents, 2)}
		if s.Currency != "" {
			cells = append(cells, s.otherText(l.Other, "no rate"))
		}
		t.figures(cells, "", top)

		d.text(subtle)
		d.SetFont(font, "", 8)
		d.SetXY(margin, top+rowLine)
		d.CellFormat(t.w(0), rowLine, at.Format("15:04"), "", 0, "L", false, 0, "")
		where := NetworkName(l.ChainID)
		if l.Payments > 1 {
			where += ", " + strconv.Itoa(l.Payments) + " transactions, each in the CSV export"
		}
		d.SetXY(t.x(1), top+rowLine)
		whereW := d.GetStringWidth(where) + 2.5
		d.CellFormat(whereW, rowLine, where, "", 0, "L", false, 0, "")
		if l.Payments <= 1 {
			link := TxURL(l.ChainID, l.TxHash)
			if link != "" {
				d.text(accent)
			}
			d.SetFont(mono, "", 6.8)
			d.CellFormat(margin+width-t.x(1)-whereW, rowLine, l.TxHash, "", 0, "L", false, 0, link)
		}
		d.SetY(top + 2*rowLine + rowPad)
	}
	d.hairline(line)
	cells := []string{"Total", "", "", plain(all.usd, 2)}
	if s.Currency != "" {
		cells = append(cells, s.otherText(all.other, "—"))
	}
	top := d.GetY() + 2
	t.figures(cells, "B", top)
	d.SetY(top + rowLine + 7)
}

// figures draws one line of cells; a number too wide for its column shrinks, it is never cut.
func (t table) figures(cells []string, style string, y float64) {
	d := t.d
	d.text(ink)
	d.SetFont(font, style, 9.5)
	for i, c := range cells {
		size := 9.5
		for d.GetStringWidth(c) > t.w(i) && size > 4 {
			size -= 0.5
			d.SetFontSize(size)
		}
		d.SetXY(t.x(i), y)
		d.CellFormat(t.w(i), rowLine, c, "", 0, t.align(i), false, 0, "")
		if size < 9.5 {
			d.SetFontSize(9.5)
		}
	}
}

func (d doc) statementNotes(all sum, s Statement) {
	var notes []string
	if s.Currency != "" && all.other == nil {
		notes = append(notes, "A payment without an ECB rate for its day has no "+s.Currency+" value, so the "+
			s.Currency+" total is left out.")
	}
	switch {
	case s.LeftOut == 1:
		notes = append(notes, "1 more payment in is not listed: it matches no invoice, checkout or AI agent payment, "+
			"or it needs review.")
	case s.LeftOut > 1:
		notes = append(notes, strconv.Itoa(s.LeftOut)+" more payments in are not listed: they match no invoice, "+
			"checkout or AI agent payment, or they need review.")
	}
	notes = append(notes, "Income is confirmed money in that paid an invoice, a checkout or an AI agent's request, or "+
		"that the account holder labelled income. AI agent payments are one line per day, network and token.",
		"USD counts each stablecoin as 1 USD. Totals add the rounded lines.",
		"A PDF can be edited. To check a payment, open its transaction on the network's explorer.")
	d.SetFont(font, "", 8.5)
	d.pageFor(lineHeight + 1 + float64(len(d.fit(notes[0], width, 6)))*rowLine)
	d.heading("Notes")
	d.SetFont(font, "", 8.5)
	d.text(muted)
	for _, n := range notes {
		lines := d.fit(n, width, 6)
		d.pageFor(float64(len(lines)) * rowLine)
		for _, l := range lines {
			d.CellFormat(width, rowLine, l, "", 1, "L", false, 0, "")
		}
		d.Ln(1)
	}
	d.text(ink)
}

func plain(minor *big.Int, decimals int) string {
	return strings.TrimSuffix(Amount(minor, decimals, ""), " ")
}
