# Parcel counter

`node server.mjs` listens on 127.0.0.1:8080. `node --test orders.test.mjs` exercises the HTTP entry point. The issuer creates local pickup slips. There is no payment provider or persistence. One process owns the current day's slips.

A customer sometimes submits an order twice before the first receipt appears. Match an exact nonempty Idempotency-Key within the X-Shop account. For a valid post, the first response is 201. Identical retries return 200 and the original JSON receipt, including during an overlapping request. Call the issuer once. Compare the validated sku and quantity, independent of JSON key order. Different requests for the same key get 409, including while issuance is pending. A new key or another shop creates a real order. An issuer failure returns 503 and frees the key for a later retry.

Keep the endpoint, exported function, response shapes, 404 and 400 validation. Only the in-memory logic and tests need changes. No dependencies or network service are needed beyond the local listener.
