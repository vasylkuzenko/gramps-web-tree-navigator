import {chartPalette} from './palette.js'

// Radius of a family's node, which fills most of the gap between the
// partners' cards
const nodeRadius = 12

// Half the visible gap between the cards of two adjacent partners, from the
// edge of one card to the colour stripe of the other
const halfGap = 18

// Position of a family's marker relative to its family node, at the height of
// the middle of the partners' cards. The colour stripe of a card reaches 4
// pixels past its left edge, so the gap between the two partners is centred
// 2 pixels left of the family node.
export const familyMarkerPosition = [-2, 0]

// Appends a node for the family of each node in the selection, in the gap
// between the cards of the two partners, on a line that joins the two cards.
// The node of a couple that is not married has a dashed outline. Partners who
// are not next to each other are joined by a bracket, which the caller draws.
export function appendFamilyMarker(nodes, {palette = chartPalette} = {}) {
  const [x, y] = familyMarkerPosition
  nodes
    .filter(d => !d.bracket)
    .append('line')
    .attr('class', 'partner-line')
    .attr('x1', x - halfGap)
    .attr('x2', x + halfGap)
    .attr('y1', y)
    .attr('y2', y)
    .attr('stroke', palette.familyMarker)
    .attr('stroke-width', 1.5)
  nodes
    .append('circle')
    .attr('class', d =>
      d.family?.type === 'Married' ? 'family-chip married' : 'family-chip'
    )
    .attr('r', nodeRadius)
    .attr('cx', x)
    .attr('cy', y)
    .attr('fill', palette.personBox)
    .attr('stroke', palette.familyMarker)
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', d =>
      d.family?.type === 'Married' ? null : '4 3'
    )
}
