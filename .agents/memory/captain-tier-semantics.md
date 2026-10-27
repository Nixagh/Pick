---
name: Captain tier semantics
description: Domain meaning of score tiers and the captain-selection submodes.
---

For AutoChess ranking, lower scores indicate stronger players: Tier 1 is the lower-score group and Tier 2 is the higher-score group. Tier 1 should contain an even number of players. Keep equal scores in the same tier when an even boundary makes that possible; choose the valid boundary nearest to an even split. If all non-empty boundaries cut through a tie, use the closest even cut. In the same-tier random submode, choose the first captain uniformly from the selected players, then choose the remaining captains from that captain's tier when possible.

**Why:** The host-facing options describe these as score tiers, and confusing score direction would reverse the intended strength grouping. Equal-score players split across tiers caused inconsistent captain and team assignment; the user wants Tier 1 counts to stay even.

**How to apply:** Keep UI badges, captain selection, capacity checks, and automatic team assignment aligned with this score direction and the shared even-count/tie-boundary rule.
