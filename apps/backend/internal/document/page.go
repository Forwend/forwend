// Package document renders PDFs and the formats emails share; the same input always gives the same bytes.
package document

import (
	"bytes"
	_ "embed"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"codeberg.org/go-pdf/fpdf"
	"github.com/boombuler/barcode/qr"
)

// Noto Sans: Latin, Greek and Cyrillic, with same-width digits; license in fonts/OFL.txt.
var (
	//go:embed fonts/NotoSans-Regular.ttf
	regular []byte
	//go:embed fonts/NotoSans-Bold.ttf
	bold []byte
	// A copy of packages/ui-web/src/icons/logo-data.ts; a test keeps them equal.
	//go:embed logo.path
	logoPath string
)

// A4 in mm; splitLeft/splitRight lock hero, parties, metadata and totals onto one 52/48 vertical axis.
const (
	pageHeight = 297.0
	margin     = 20.0
	width      = 170.0
	splitLeft  = 88.4
	splitRight = width - splitLeft
	lineHeight = 5.0
	rowLine    = 4.6
	rowPad     = 2.2
	gutter     = 4.0
	font       = "Noto"
	mono       = "Courier" // core font: hashes and addresses are ASCII
)

// Light theme from packages/design-tokens/src/tokens.css.
var (
	ink        = [3]int{0x0e, 0x0f, 0x0e}
	muted      = [3]int{0x5b, 0x5e, 0x5a}
	subtle     = [3]int{0x67, 0x6a, 0x66}
	line       = [3]int{0xcb, 0xcd, 0xc8}
	faint      = [3]int{0xe8, 0xe9, 0xe6}
	surface    = [3]int{0xf6, 0xf7, 0xf5}
	accent     = [3]int{0x4f, 0x6a, 0x07}
	accentSoft = [3]int{0xee, 0xf4, 0xdf}
)

type doc struct{ *fpdf.Fpdf }

func open(kind, label, author string, date time.Time, logo []byte, test bool, id string) doc {
	name := strings.TrimSpace(kind + " " + label)
	d := doc{fpdf.New("P", "mm", "A4", "")}
	d.SetMargins(margin, margin, margin)
	d.SetAutoPageBreak(true, margin)
	d.SetCellMargin(0)
	d.AddUTF8FontFromBytes(font, "", regular)
	d.AddUTF8FontFromBytes(font, "B", bold)
	d.SetTitle(name, true)
	d.SetAuthor(author, true)
	d.SetCreator("Forwend", true)
	d.SetLang("en")
	d.SetCreationDate(date)
	d.SetModificationDate(date)
	d.SetCatalogSort(true)
	d.AliasNbPages("{pages}")
	d.SetFooterFunc(func() {
		d.SetY(-margin + 6)
		d.SetFont(font, "", 7.5)
		d.text(subtle)
		nameW := d.GetStringWidth(name)
		d.CellFormat(nameW, lineHeight, name, "", 0, "L", false, 0, "")
		// Left-aligned in its own column: fpdf measures the {pages} alias, not the final count, so right-align would drift.
		d.SetX(margin + nameW + 6)
		d.CellFormat(28, lineHeight, fmt.Sprintf("Page %d of {pages}", d.PageNo()), "", 0, "L", false, 0, "")
		if id != "" {
			d.SetX(margin + width/2)
			d.SetFont(mono, "", 6.5)
			d.CellFormat(width/2, lineHeight, "ID "+id, "", 0, "R", false, 0, "")
		}
		d.text(ink)
	})
	d.AddPage()

	// The name and the title share one size and one cell height, so they share a baseline.
	const headSize, headHeight = 14.0, 7.5
	d.SetFont(font, "B", headSize)
	_, em := d.GetFontSize()
	// fpdf sets the baseline 0.3 em under the cell's middle; Noto's capitals are 0.714 em tall.
	middle := margin + headHeight/2 + (0.3-0.714/2)*em
	badgeX, badgeY := margin, middle-2.6
	if logo != nil {
		opts := fpdf.ImageOptions{ImageType: "PNG"}
		info := d.RegisterImageOptionsReader("logo", opts, bytes.NewReader(logo))
		w, h := 50.0, 10.0
		if info != nil && info.Width()*h > info.Height()*w {
			h = w * info.Height() / info.Width()
		} else if info != nil {
			w = h * info.Width() / info.Height()
		}
		d.ImageOptions("logo", margin, margin, w, h, false, opts, 0, "")
		badgeX = margin + w + 3.5
		badgeY = margin + max(0.0, (h-5.2)/2)
	} else {
		d.color(ink)
		const markHeight = 6.0
		nameX := margin + d.logo(margin, middle-markHeight/2, markHeight) + 2.5
		d.SetXY(nameX, margin)
		d.text(ink)
		brandW := d.GetStringWidth("Forwend")
		d.CellFormat(brandW, headHeight, "Forwend", "", 0, "L", false, 0, "")
		badgeX = nameX + brandW + 3.5
	}
	if test {
		d.testnetBadge(badgeX, badgeY)
	}
	d.SetXY(margin+width/2, margin)
	d.SetFont(font, "B", headSize)
	d.text(ink)
	d.CellFormat(width/2, headHeight, kind, "", 2, "R", false, 0, "")
	d.SetFont(font, "", 9.5)
	d.text(muted)
	d.CellFormat(width/2, lineHeight, label, "", 1, "R", false, 0, "")
	d.text(ink)
	return d
}

func (d doc) color(c [3]int) { d.SetFillColor(c[0], c[1], c[2]) }
func (d doc) text(c [3]int)  { d.SetTextColor(c[0], c[1], c[2]) }

func hexColor(s string) ([3]int, bool) {
	var c [3]int
	_, err := fmt.Sscanf(s, "#%02x%02x%02x", &c[0], &c[1], &c[2])
	return c, err == nil && len(s) == 7
}

func (d doc) rule() { d.hairline(line) }

func (d doc) hairline(c [3]int) {
	d.SetDrawColor(c[0], c[1], c[2])
	d.SetLineWidth(0.2)
	d.Line(margin, d.GetY(), margin+width, d.GetY())
}

type logoOp struct {
	move bool
	p    [6]float64
}

var (
	logoOpsOnce sync.Once
	logoOps     []logoOp
)

func parsedLogoOps() []logoOp {
	logoOpsOnce.Do(func() {
		f := strings.FieldsFunc(logoPath, func(r rune) bool { return r == ' ' || r == ',' || r == '\n' })
		num := func(i int) float64 { v, _ := strconv.ParseFloat(f[i], 64); return v }
		for i := 0; i < len(f); {
			switch f[i] {
			case "M":
				logoOps = append(logoOps, logoOp{move: true, p: [6]float64{num(i + 1), num(i + 2)}})
				i += 3
			case "C":
				i++
				for i+5 < len(f) && f[i] != "M" && f[i] != "C" {
					logoOps = append(logoOps, logoOp{p: [6]float64{
						num(i), num(i + 1), num(i + 2), num(i + 3), num(i + 4), num(i + 5),
					}})
					i += 6
				}
			default:
				i++
			}
		}
	})
	return logoOps
}

// logo draws the mark from its SVG path, which has only absolute M and C commands, and returns its width.
// It fits the drawn shape, not the viewBox: that has empty space around the shape, more above than below.
func (d doc) logo(x, y, height float64) float64 {
	const minX, minY, maxX, maxY = 366.1, 209.4, 1681.9, 1758.0
	scale := height / (maxY - minY)
	pt := func(vx, vy float64) (float64, float64) { return x + (vx-minX)*scale, y + (vy-minY)*scale }
	for i, op := range parsedLogoOps() {
		if op.move {
			if i > 0 {
				d.ClosePath()
			}
			d.MoveTo(pt(op.p[0], op.p[1]))
		} else {
			x1, y1 := pt(op.p[0], op.p[1])
			x2, y2 := pt(op.p[2], op.p[3])
			x3, y3 := pt(op.p[4], op.p[5])
			d.CurveBezierCubicTo(x1, y1, x2, y2, x3, y3)
		}
	}
	d.ClosePath()
	d.DrawPath("F")
	return (maxX - minX) * scale
}

func (d doc) party(x, y float64, heading, name string, details ...string) float64 {
	w := splitRight
	d.SetXY(x, y)
	d.text(subtle)
	d.SetFont(font, "B", 7.5)
	d.CellFormat(w, lineHeight, heading, "", 2, "L", false, 0, "")
	d.SetY(d.GetY() + 0.5)
	d.text(ink)
	d.SetFont(font, "B", 10)
	for _, l := range d.fit(name, w, 4) {
		d.SetX(x)
		d.CellFormat(w, lineHeight, l, "", 2, "L", false, 0, "")
	}
	d.SetFont(font, "", 9.5)
	d.text(muted)
	for _, text := range details {
		for _, l := range d.fit(text, w, 8) {
			d.SetX(x)
			d.CellFormat(w, rowLine, l, "", 2, "L", false, 0, "")
		}
	}
	d.text(ink)
	return d.GetY()
}

func (d doc) facts(pairs ...[2]string) {
	var active [][2]string
	for _, p := range pairs {
		if p[1] != "" {
			active = append(active, p)
		}
	}
	if len(active) == 0 {
		return
	}
	y, bottom := d.GetY(), d.GetY()
	// Up to 3 facts snap to the 26 / 26 / 48 grid matching the 52 / 48 split; 4 facts divide evenly.
	xs := []float64{margin, margin + splitLeft/2, margin + splitLeft}
	ws := []float64{splitLeft/2 - 3, splitLeft/2 - 3, splitRight}
	if len(active) > 3 {
		col := width / float64(len(active))
		xs = make([]float64, len(active))
		ws = make([]float64, len(active))
		for i := range active {
			xs[i], ws[i] = margin+float64(i)*col, col-2
		}
	}
	for i, p := range active {
		d.SetXY(xs[i], y)
		d.text(subtle)
		d.SetFont(font, "", 8)
		d.CellFormat(ws[i], lineHeight, p[0], "", 2, "L", false, 0, "")
		d.text(ink)
		d.SetFont(font, "", 9.2)
		for _, l := range d.fit(p[1], ws[i], 2) {
			d.SetX(xs[i])
			d.CellFormat(ws[i], rowLine, l, "", 2, "L", false, 0, "")
		}
		bottom = max(bottom, d.GetY())
	}
	d.SetXY(margin, bottom+6)
}

// table repeats its header on every page; columns from right on are right-aligned.
type table struct {
	d     doc
	cols  []float64
	heads []string
	right int
}

const headerHeight = lineHeight + 1

func (t table) align(i int) string {
	if i >= t.right {
		return "R"
	}
	return "L"
}

func (t table) x(i int) float64 {
	x := margin
	for _, c := range t.cols[:i] {
		x += c
	}
	if i > 0 {
		x += gutter / 2
	}
	return x
}

func (t table) w(i int) float64 {
	w := t.cols[i]
	if i > 0 {
		w -= gutter / 2
	}
	if i < len(t.cols)-1 {
		w -= gutter / 2
	}
	return w
}

func (t table) header() {
	d := t.d
	y := d.GetY()
	d.SetFont(font, "B", 7.5)
	d.text(subtle)
	for i, h := range t.heads {
		d.SetXY(t.x(i), y)
		d.CellFormat(t.w(i), lineHeight, h, "", 0, t.align(i), false, 0, "")
	}
	d.SetY(y + headerHeight)
	d.hairline(line)
	d.text(ink)
}

func (t table) room(h float64) {
	if t.d.GetY()+h > pageHeight-margin {
		t.d.AddPage()
		t.header()
	}
}

func height(cells [][]string) float64 {
	n := 0
	for _, c := range cells {
		n = max(n, len(c))
	}
	return float64(n)*rowLine + 2*rowPad
}

func (t table) row(cells [][]string, extra float64) float64 {
	d := t.d
	top := d.GetY() + rowPad
	n := 0
	for i, c := range cells {
		for j, l := range c {
			d.SetXY(t.x(i), top+float64(j)*rowLine)
			d.CellFormat(t.w(i), rowLine, l, "", 0, t.align(i), false, 0, "")
		}
		n = max(n, len(c))
	}
	under := top + float64(n)*rowLine
	d.SetY(under + extra + rowPad)
	return under
}

func (d doc) hash(y float64, chainID uint64, txHash string) {
	link := TxURL(chainID, txHash)
	d.SetXY(margin, y)
	d.SetFont(mono, "", 7)
	d.text(muted)
	d.CellFormat(width-30, rowLine, txHash, "", 0, "L", false, 0, link)
	if n := networks[chainID]; link != "" {
		d.SetFont(font, "", 8)
		d.text(accent)
		d.SetXY(margin+width-30, y)
		d.CellFormat(30, rowLine, "View on "+n.explorer, "", 0, "R", false, 0, link)
	}
	d.text(ink)
}

func (d doc) totalsHeight(rows [][2]string) float64 {
	h := 0.0
	d.SetFont(font, "B", 10.5)
	for _, r := range rows {
		h += float64(len(d.fit(r[1], 44, 12)))*lineHeight + 1.2
	}
	if len(rows) > 1 {
		h += 2.2
	}
	return h
}

func (d doc) totals(rows [][2]string, w float64, strong bool) {
	x := margin + width - w
	for i, r := range rows {
		style, size := "", 9.5
		isFinal := strong && i == len(rows)-1
		if isFinal {
			style, size = "B", 10.5
		}
		d.SetFont(font, style, size)
		value := d.fit(r[1], 44, 12) // never cut
		extra := 0.0
		if isFinal && len(rows) > 1 {
			extra = 2.2
		}
		d.pageFor(float64(len(value))*lineHeight + extra)
		// Separate the final total only when rows (Subtotal, fees, Received) sit above it.
		if isFinal && len(rows) > 1 {
			ruleY := d.GetY() + 0.8
			d.SetDrawColor(faint[0], faint[1], faint[2])
			d.SetLineWidth(0.2)
			d.Line(x, ruleY, margin+width, ruleY)
			d.SetY(ruleY + 1.4)
		}
		y := d.GetY() + 0.6
		d.text(muted)
		if style == "B" {
			d.text(ink)
		}
		d.SetXY(x, y)
		d.CellFormat(w-46, lineHeight, r[0], "", 0, "L", false, 0, "")
		d.text(ink)
		for j, l := range value {
			d.SetXY(margin+width-44, y+float64(j)*lineHeight)
			d.CellFormat(44, lineHeight, l, "", 0, "R", false, 0, "")
		}
		d.SetY(y + float64(len(value))*lineHeight + 0.6)
	}
}

func (d doc) heading(text string) {
	d.pageFor(3 * lineHeight)
	d.text(subtle)
	d.SetFont(font, "B", 7.5)
	d.CellFormat(width, lineHeight, text, "", 1, "L", false, 0, "")
	d.text(ink)
	d.Ln(1)
}

func (d doc) note(text string) {
	if text == "" {
		return
	}
	d.heading("Note")
	d.SetFont(font, "", 9.5)
	d.text(muted)
	for _, l := range d.fit(text, width, 30) {
		d.pageFor(lineHeight)
		d.CellFormat(width, lineHeight, l, "", 1, "L", false, 0, "")
	}
	d.text(ink)
	d.Ln(6)
}

func (d doc) code(link, title string, lines ...string) {
	const size, pad, gap = 28.0, 4.5, 7.0
	x, w := margin+pad+size+gap, width-2*pad-size-gap
	d.SetFont(font, "", 9.5)
	var text [][]string
	n := 0
	for _, l := range lines {
		text = append(text, d.fit(l, w, 6))
		n += len(text[len(text)-1])
	}
	d.SetFont(font, "", 8.5)
	url := d.fit(link, w, 3)
	h := 2*pad + max(size, 6.5+float64(n)*rowLine+1.5+float64(len(url))*4.2)
	d.pageFor(h)
	// Anchor the payment QR box near the bottom of a populated page; if it started a fresh page, keep it at the top.
	if bottomY := pageHeight - margin - 6 - h; d.GetY() > margin && d.GetY() < bottomY {
		d.SetY(bottomY)
	}
	y := d.GetY()
	d.SetDrawColor(line[0], line[1], line[2])
	d.SetLineWidth(0.2)
	d.RoundedRect(margin, y, width, h, 2.5, "1234", "D")
	d.qr(link, margin+pad, y+pad, size)
	d.SetXY(x, y+pad-0.5)
	d.SetFont(font, "B", 11)
	d.text(ink)
	d.CellFormat(w, 6.5, title, "", 2, "L", false, 0, "")
	d.SetFont(font, "", 9.5)
	for i, ls := range text {
		d.text(muted)
		if i == 0 {
			d.text(ink)
		}
		for _, l := range ls {
			d.SetX(x)
			d.CellFormat(w, rowLine, l, "", 2, "L", false, 0, "")
		}
	}
	d.SetXY(x, d.GetY()+1.5)
	d.SetFont(font, "", 8.5)
	d.text(accent)
	for _, l := range url {
		d.SetX(x)
		d.CellFormat(w, 4.2, l, "", 2, "L", false, 0, link)
	}
	d.text(ink)
	d.SetXY(margin, y+h+6)
}

// qr is always ink on white: scanners read dark on light.
func (d doc) qr(text string, x, y, size float64) {
	code, err := qr.Encode(text, qr.M, qr.Auto)
	if err != nil {
		d.SetError(fmt.Errorf("QR code: %w", err)) // output returns it
		return
	}
	n := code.Bounds().Dx()
	m := size / float64(n)
	d.color(ink)
	for row := range n {
		for col := 0; col < n; {
			if r, _, _, _ := code.At(col, row).RGBA(); r != 0 {
				col++
				continue
			}
			run := col
			for run < n {
				if r, _, _, _ := code.At(run, row).RGBA(); r != 0 {
					break
				}
				run++
			}
			d.Rect(x+float64(col)*m, y+float64(row)*m, float64(run-col)*m, m, "F")
			col = run
		}
	}
}

func (d doc) pageFor(h float64) {
	if d.GetY()+h > pageHeight-margin {
		d.AddPage()
	}
}

func (d doc) fit(text string, w float64, maxLines int) []string {
	lines := d.SplitText(strings.ReplaceAll(bmp(text), "\r", ""), w)
	if len(lines) <= maxLines {
		return lines
	}
	lines = lines[:maxLines]
	last := []rune(lines[maxLines-1])
	for len(last) > 0 && d.GetStringWidth(string(last)+"…") > w {
		last = last[:len(last)-1]
	}
	lines[maxLines-1] = string(last) + "…"
	return lines
}

// fpdf panics on characters above U+FFFF, such as emoji.
func bmp(s string) string {
	return strings.Map(func(r rune) rune {
		if r > 0xFFFF {
			return '?'
		}
		return r
	}, s)
}

func (d doc) output() ([]byte, error) {
	var b bytes.Buffer
	if err := d.Output(&b); err != nil {
		return nil, fmt.Errorf("render PDF: %w", err)
	}
	return b.Bytes(), nil
}

// statusPill draws a quiet state tag (soft olive for Paid, neutral surface for other non-default states) and returns its width.
func (d doc) statusPill(x, y float64, text string, paid bool) float64 {
	d.SetFont(font, "B", 8)
	const padX, h = 2.4, 5.0
	w := d.GetStringWidth(text) + 2*padX
	if paid {
		d.color(accentSoft)
		d.RoundedRect(x, y, w, h, 1.1, "1234", "F")
		d.text(accent)
	} else {
		d.color(surface)
		d.SetDrawColor(line[0], line[1], line[2])
		d.SetLineWidth(0.2)
		d.RoundedRect(x, y, w, h, 1.1, "1234", "FD")
		d.text(muted)
	}
	d.SetXY(x, y)
	d.CellFormat(w, h, text, "", 0, "C", false, 0, "")
	d.text(ink)
	return w
}

// testnetBadge draws a compact Testnet pill beside the header logo on test-mode PDFs.
func (d doc) testnetBadge(x, y float64) {
	d.SetFont(font, "B", 7.5)
	const padX, h = 2.4, 5.2
	w := d.GetStringWidth("Testnet") + 2*padX
	d.color(surface)
	d.SetDrawColor(line[0], line[1], line[2])
	d.SetLineWidth(0.2)
	d.RoundedRect(x, y, w, h, 1.4, "1234", "FD")
	d.text(muted)
	d.SetXY(x, y)
	d.CellFormat(w, h, "Testnet", "", 0, "C", false, 0, "")
	d.text(ink)
}
