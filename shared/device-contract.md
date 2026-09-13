# Device configuration contract

This document describes the conceptual configuration payload shared by the companion app and firmware. It is independent of transport: a future BLE, Wi-Fi, simulator, or provisioning path must carry the same configuration model.

## Fields and defaults

| Field | Type | Default | Constraints |
| --- | --- | --- | --- |
| `message` | string | `Hello from Hairclip` | Maximum 80 characters. Empty is allowed. |
| `theme` | string identifier | `ocean` | Non-empty identifier. The current temporary identifiers are `ocean`, `sunset`, and `mono`. |
| `brightness` | number | `80` | Integer from 10 through 100, inclusive. |

Example payload:

```json
{
  "message": "Hello from Hairclip",
  "theme": "ocean",
  "brightness": 80
}
```

There is no protocol versioning, serialization framework, or generated schema yet. Each platform validates and maps this small conceptual model in its native code.
