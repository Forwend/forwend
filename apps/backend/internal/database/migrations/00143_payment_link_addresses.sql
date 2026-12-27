-- An owner may choose a new link's address (R-140, D-94). The identity guard still stops it from changing, and a link is
-- never deleted, so an address on a printed code can't move to another payee.
-- +goose Up
ALTER TABLE payment_links DROP CONSTRAINT payment_links_slug_check;
ALTER TABLE payment_links ADD CONSTRAINT payment_links_slug_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 3 AND 40);

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM payment_links WHERE slug !~ '^[a-z0-9]{12}$') THEN
        RAISE EXCEPTION 'can''t roll back: owners chose payment link addresses';
    END IF;
END;
$$;
-- +goose StatementEnd
ALTER TABLE payment_links DROP CONSTRAINT payment_links_slug_check;
ALTER TABLE payment_links ADD CONSTRAINT payment_links_slug_check CHECK (slug ~ '^[a-z0-9]{12}$');
