package profile

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/draw"
	_ "image/jpeg"
	"image/png"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	MaxLogoBytes        = 1 << 20
	MaxLogoSide         = 1024
	maxStoredLogoWidth  = 512
	maxStoredLogoHeight = 256
)

var ErrNoLogo = errors.New("store has no logo")

// SaveStoreLogo keeps upload as a PNG of its pixels, so no metadata or other content it carried is ever served.
func (s *Service) SaveStoreLogo(ctx context.Context, profileID, storeID string, upload []byte) (Store, error) {
	logo, err := logoPNG(upload)
	if err != nil {
		return Store{}, err
	}
	return s.setLogo(ctx, profileID, storeID, logo)
}

func (s *Service) DeleteStoreLogo(ctx context.Context, profileID, storeID string) (Store, error) {
	return s.setLogo(ctx, profileID, storeID, nil)
}

func (s *Service) setLogo(ctx context.Context, profileID, storeID string, logo []byte) (Store, error) {
	if !lowercaseUUID.MatchString(storeID) {
		return Store{}, ErrStoreNotFound
	}
	rows, err := s.pool.Query(ctx, `UPDATE stores SET logo = $3, logo_at = CASE WHEN $3::bytea IS NULL THEN NULL ELSE now() END,
		updated_at = now() WHERE profile_id = $1 AND id = $2 RETURNING `+storeColumns, profileID, storeID, logo)
	if err != nil {
		return Store{}, fmt.Errorf("save store logo: %w", err)
	}
	st, err := pgx.CollectExactlyOneRow(rows, scanStore)
	if errors.Is(err, pgx.ErrNoRows) {
		return Store{}, ErrStoreNotFound
	}
	if err != nil {
		return Store{}, fmt.Errorf("save store logo: %w", err)
	}
	return st, nil
}

// StoreLogo is public: the store id is the public project ID.
func (s *Service) StoreLogo(ctx context.Context, storeID string) ([]byte, time.Time, error) {
	if !lowercaseUUID.MatchString(storeID) {
		return nil, time.Time{}, ErrNoLogo
	}
	var logo []byte
	var at time.Time
	err := s.pool.QueryRow(ctx, "SELECT logo, logo_at FROM stores WHERE id = $1 AND logo IS NOT NULL", storeID).
		Scan(&logo, &at)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, time.Time{}, ErrNoLogo
	}
	if err != nil {
		return nil, time.Time{}, fmt.Errorf("read store logo: %w", err)
	}
	return logo, at, nil
}

// StoreLogoMeta returns a store logo's hash prefix and timestamp without reading its bytes.
func (s *Service) StoreLogoMeta(ctx context.Context, storeID string) (sha256Hex string, at time.Time, err error) {
	if !lowercaseUUID.MatchString(storeID) {
		return "", time.Time{}, ErrNoLogo
	}
	err = s.pool.QueryRow(ctx, "SELECT logo_sha256, logo_at FROM stores WHERE id = $1 AND logo_sha256 IS NOT NULL", storeID).
		Scan(&sha256Hex, &at)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", time.Time{}, ErrNoLogo
	}
	if err != nil {
		return "", time.Time{}, fmt.Errorf("read store logo metadata: %w", err)
	}
	return sha256Hex, at, nil
}

func logoPNG(upload []byte) ([]byte, error) {
	invalid := fmt.Errorf("%w: logo must be a PNG or JPEG of at most %d bytes and %d pixels a side", ErrInvalid,
		MaxLogoBytes, MaxLogoSide)
	if len(upload) > MaxLogoBytes {
		return nil, invalid
	}
	// The size first, so a small file claiming a huge image is refused before it is decoded.
	cfg, format, err := image.DecodeConfig(bytes.NewReader(upload))
	if err != nil || (format != "png" && format != "jpeg") || cfg.Width < 1 || cfg.Height < 1 ||
		cfg.Width > MaxLogoSide || cfg.Height > MaxLogoSide {
		return nil, invalid
	}
	img, _, err := image.Decode(bytes.NewReader(upload))
	if err != nil {
		return nil, invalid
	}
	// 8-bit RGBA: the PDF writer refuses 16-bit and interlaced PNGs.
	b := img.Bounds()
	rgba := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(rgba, rgba.Bounds(), img, b.Min, draw.Src)
	rgba = downscaleLogo(rgba)
	var out bytes.Buffer
	enc := png.Encoder{CompressionLevel: png.BestCompression}
	if err := enc.Encode(&out, rgba); err != nil {
		return nil, fmt.Errorf("encode store logo: %w", err)
	}
	return out.Bytes(), nil
}

// downscaleLogo shrinks oversized logos into maxStoredLogoWidth x maxStoredLogoHeight while keeping aspect ratio.
func downscaleLogo(src *image.NRGBA) *image.NRGBA {
	srcW, srcH := src.Bounds().Dx(), src.Bounds().Dy()
	if srcW <= maxStoredLogoWidth && srcH <= maxStoredLogoHeight {
		return src
	}
	var dstW, dstH int
	if srcW*maxStoredLogoHeight >= srcH*maxStoredLogoWidth {
		dstW = maxStoredLogoWidth
		dstH = max(1, (srcH*maxStoredLogoWidth+srcW/2)/srcW)
	} else {
		dstH = maxStoredLogoHeight
		dstW = max(1, (srcW*maxStoredLogoHeight+srcH/2)/srcH)
	}
	dst := image.NewNRGBA(image.Rect(0, 0, dstW, dstH))
	for y := range dstH {
		sy := min(max((float64(y)+0.5)*float64(srcH)/float64(dstH)-0.5, 0), float64(srcH-1))
		y0 := int(sy)
		y1, fy := min(y0+1, srcH-1), sy-float64(y0)
		for x := range dstW {
			sx := min(max((float64(x)+0.5)*float64(srcW)/float64(dstW)-0.5, 0), float64(srcW-1))
			x0 := int(sx)
			x1, fx := min(x0+1, srcW-1), sx-float64(x0)
			o00, o10 := src.PixOffset(x0, y0), src.PixOffset(x1, y0)
			o01, o11 := src.PixOffset(x0, y1), src.PixOffset(x1, y1)
			a00, a10 := float64(src.Pix[o00+3])*(1-fx)*(1-fy), float64(src.Pix[o10+3])*fx*(1-fy)
			a01, a11 := float64(src.Pix[o01+3])*(1-fx)*fy, float64(src.Pix[o11+3])*fx*fy
			a := a00 + a10 + a01 + a11
			if a <= 0 {
				continue
			}
			di := dst.PixOffset(x, y)
			for c := range 3 {
				v := float64(src.Pix[o00+c])*a00 + float64(src.Pix[o10+c])*a10 +
					float64(src.Pix[o01+c])*a01 + float64(src.Pix[o11+c])*a11
				dst.Pix[di+c] = uint8(min(255, int(v/a+0.5)))
			}
			dst.Pix[di+3] = uint8(min(255, int(a+0.5)))
		}
	}
	return dst
}
