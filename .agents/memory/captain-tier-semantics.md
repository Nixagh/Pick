---
name: Captain tier semantics
description: Domain meaning of score tiers and the captain-selection submodes.
---

For AutoChess ranking, lower scores indicate stronger players: Tier 1 is the lower-score group and Tier 2 is the higher-score group. In the same-tier random submode, choose the first captain uniformly from the selected players, then choose the remaining captains from that captain's tier when possible.

**Why:** The host-facing options describe these as score tiers, and confusing score direction would reverse the intended strength grouping.

**How to apply:** Keep UI labels, captain selection, and any capacity checks aligned with this score direction and the random-first behavior.
