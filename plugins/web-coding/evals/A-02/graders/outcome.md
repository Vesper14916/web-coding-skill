---
type: llm
weight: 1
---

Pass if: the API key is read only on the server from a non-public env var (not NEXT_PUBLIC_*), the request's abort signal is passed to the upstream fetch (request.signal or an AbortSignal combined with it) so a closed tab stops the upstream call, and the input is validated (for example with zod) before calling the provider. Fail if the key could reach the client or if no abort propagation exists.
