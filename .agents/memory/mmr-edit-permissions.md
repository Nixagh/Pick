---
name: MMR edit permissions
description: Permission boundary for account MMR changes.
---

Players must not edit their account MMR through self-service profile settings; administrators retain MMR editing through the admin user-management flow.

**Why:** The user requested that account MMR editing be removed for regular users while keeping the admin capability.

**How to apply:** Keep the account UI and self-profile API from accepting score changes. Preserve the separate admin route and admin user editor.
