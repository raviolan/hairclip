# Device configuration contract

This document describes the conceptual configuration payload shared by the companion app and firmware. It is independent of transport: a future BLE, Wi-Fi, simulator, or provisioning path must carry the same configuration model.

## Fields and defaults

| Field | Type | Default | Constraints |
| --- | --- | --- | --- |
| `message` | string | `Hello from Hairclip` | Maximum 80 characters. Empty is allowed. |
| `theme` | string identifier | `GASLIGHT` | One of the exact values below. |
| `brightness` | number | `80` | Integer from 10 through 100, inclusive. |
| `orientation` | string identifier | `plugFacingRight` | `plugFacingRight` or `plugFacingLeft`. |

Example payload:

```json
{
  "message": "Hello from Hairclip",
  "theme": "GASLIGHT",
  "brightness": 80,
  "orientation": "plugFacingRight"
}
```

Theme colors (with black message text) are: `GASLIGHT` `#DECE11`, `BADDIE`
`#B4DD13`, `BEST FRIENDS 4EVER` `#BFF4E0`, `CASH$FLOW` `#BA66ED`, `BOOBZ`
`#B00B50`, `IDK IT WAS JUST CUTE` `#39D4FC`, `PRINCESS TOADSTOOL`
`#FF6294`, and `PEACH` `#FFB1E2`.

There is no protocol versioning, serialization framework, or generated schema yet. Each platform validates and maps this small conceptual model in its native code.
