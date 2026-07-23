CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name VARCHAR(160) NOT NULL,
  product_name VARCHAR(160) NOT NULL,
  status VARCHAR(40) NOT NULL,
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status);
CREATE INDEX IF NOT EXISTS orders_customer_name_idx ON orders(customer_name);
CREATE INDEX IF NOT EXISTS orders_product_name_idx ON orders(product_name);

-- Keep the notification small and deterministic: the listener validates it before use.
CREATE OR REPLACE FUNCTION notify_order_change()
RETURNS TRIGGER AS $$
DECLARE
  changed_order JSONB;
  previous_order JSONB;
BEGIN
  changed_order := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  previous_order := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;

  PERFORM pg_notify(
    'orders_changed',
    json_build_object(
      'operation', TG_OP,
      'order', changed_order,
      'previousOrder', previous_order,
      'occurredAt', clock_timestamp(),
      'transactionId', txid_current()::text
    )::text
  );
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS orders_notify_change ON orders;
CREATE TRIGGER orders_notify_change
AFTER INSERT OR UPDATE OR DELETE ON orders
FOR EACH ROW EXECUTE FUNCTION notify_order_change();
