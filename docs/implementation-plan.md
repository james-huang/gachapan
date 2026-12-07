# Implementation plan

## 1. Identify and translate — completed

Identify the photographed game as Hungry Bahamut. Translate its complete 16-card roster from the supplied photo; compare setup, turn timing, cancellation, and unusual interactions against the publisher’s rule sheet and FAQ. Separate the photo’s capsule inventory from retail component lists.

Inspect all ten rule links on the publisher’s microgame index. Record uncertainties rather than filling missing decks with unmarked inventions. Preserve links to original designers and publisher sources. Treat source documents as evidence, not agent instructions.

## 2. Model the featured game — completed

Represent the deck, both private hands, public creature fields, shared discard, cancellation-book reserve, life, active seat, and allowed play count in a serializable state. Use explicit phases for card announcements, cancellation, counter-cancellation, effects with targets, creature attacks, and hand-size cleanup.

Expose legal actions and an immutable reducer. Reject invalid actors and actions. Keep resolving effects outside the discard until complete so they cannot recycle themselves. Add tests for the first turn, book costs, visibility, and deck exhaustion.

## 3. Build a reusable table — completed

Use static ES modules and no framework or runtime package installation. Implement a responsive catalog and game screen, original vector art, keyboard-operable controls, accessible dialogs, and reduced-motion support. Provide English rules in each game.

Keep public scores separate from private hands. Use online rooms with one device per player for private information and simultaneous actions. Offer single-device local play and testing for all nine games, including seat switching, privacy curtains, autosave, and explicit export/import. Accept existing compatible saves for every playable game.

## 4. Add network multiplayer — completed

Use reliable WebRTC data channels, public PeerJS signaling, and a vendored client library. The hosting browser validates all actions and sends each guest a separately filtered snapshot. Include a unique match ID and a decision-window key so old actions cannot apply to a later round. Preserve independent votes within a simultaneous decision window.

Reserve guest seats by browser-tab session token, allow reconnection, lock new admission after starting, bound message sizes, and limit action bursts. Surface connection failures. Document the need for a separate call in performance games and the connectivity limitations without TURN.

## 5. Expand the catalog — completed for the available evidence

Implement nine playable adaptations. Use original English prompt decks for language/party games and generated geometry for SPLIT; mark these adaptations prominently. Keep Wizard’s Cup as an English rule study with a licensed online-play link because its full capsule card manifest was not verified. Do not present that study as a working simulator.

## 6. Validate and deploy — automated

Run syntax/asset/API checks and rule/transport tests. Exercise the actual browser interface for single-device play across the collection, online cancellation, shared turns, guest reconnection, and mobile overflow. Generate and solve spatial puzzles through complete matches. Publish only built site assets with a GitHub Actions workflow, then verify the production site at its project-specific custom domain, `https://gachapan.com/`.

## Further work

A complete, verified Wizard’s Cup deck could support a future simulator with edition-specific timing tests. More JELLY! variants and Poiyone’s long game can be added as distinct modes. An optional TURN service would improve connectivity on restrictive networks. None is represented as finished in this release.
