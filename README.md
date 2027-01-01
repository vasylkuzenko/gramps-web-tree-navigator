# Navigator for Gramps Web

**English** · [Українська](README.uk.md)

![Navigator showing four generations, compact sibling cards and the empty side panel before selection.](docs/screenshots/tree.jpg)

Navigator is a Gramps Web plugin for quickly finding relatives, viewing their profiles and editing records directly in the family tree. It shows ancestors, descendants, partners and siblings across generations in a single view.

## Key features

- **Siblings across generations** appear on smaller cards. Dots above, to the right and below indicate hidden parents, partners and children respectively.
- **Search and navigation.** Click a person to open their record, double-click to refocus the tree or click the ring between partners to open their family.
- **Generation limits.** Set ancestor and descendant depth independently from 1 to 12 generations.
- **Partner branches.** Separate options expand the partner’s tree and group ancestors by partner.
- **Native Gramps Web editors** for people, families, events, media and sources. The blue plus opens the standard dialog for adding relatives.
- **Linked records.** Browse thumbnails and photos, preview events and directly cited sources, or use the pencil to edit a record.
- **Direct links** preserve the focus and the selected person or family.
- **Controls and export.** Resize the panel, pan and zoom on touchscreens, or export the tree as SVG.
- **Languages.** English, Ukrainian and German.

## Screenshots

**Sibling cards and indicators for collapsed branches**

![Sibling cards and indicators for collapsed branches](docs/screenshots/siblings.jpg)

**A person’s record in the side panel**

![A person’s record in the side panel](docs/screenshots/selection.jpg)

**Linked events, media and sources**

![Linked events, media and sources](docs/screenshots/media-dark.jpg)

**The Gramps Web Add Family Member dialog**

![The Gramps Web Add Family Member dialog](docs/screenshots/add-relative.jpg)

**Generation limits and partner branches**

![Generation limits and partner branches](docs/screenshots/settings.jpg)

## Installation

Once Navigator appears in the [Gramps Web catalogue](https://www.grampsweb.org/plugins/), the tree owner can select **Settings → Plugins → Navigator → Install** and enable **Show in menu**. Other users enable **Load** in their browser. See [plugin settings](https://www.grampsweb.org/administration/plugins/).

<details>
<summary>Using Navigator</summary>

- Navigator opens on the home person. On a person’s page, the plugin section provides **Show in Navigator**.
- An orange glow marks the focus. A dashed blue outline marks the selected card. **Back** restores the previous focus.
- One descendant generation shows children. Two include grandchildren. Settings also control name order.
- A blue line across the panel indicates edit mode. Save changes before switching records. Editing a shared record affects all its references.
- To add a sibling, click the plus on a parent’s card and select **Child**. If the parent has several families, the standard dialog may create a new family. If linking fails, check whether the new person already exists before retrying.
- The browser remembers the panel width. Double-click the divider to reset it. On phones, tap a card to show quick actions.
- SVG exports contain names, dates and portraits. Check these details before sharing.

</details>

Requires plugin API 1.1. Tested with Gramps Web 26.12.2. Editors and previews depend on the Gramps Web version and user permissions.

© 2026 Vasyl Kuzenko · [AGPL-3.0-or-later](LICENSE) · [Third-party credits and licenses](docs/THIRD-PARTY-NOTICES.txt)
