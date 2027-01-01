import {expect, it} from 'vitest'
import {FamilyGraph} from '../src/charts/model/FamilyGraph.js'
import {layoutRelationships} from '../src/charts/layout/relationshipLayout.js'

function pedigree() {
  const people = new Map()
  const person = handle => {
    if (!people.has(handle))
      people.set(handle, {handle, extended: {families: []}})
    return people.get(handle).extended
  }
  function family(father, mother, ...kids) {
    const f = {
      handle: father + '-' + mother,
      father_handle: father,
      mother_handle: mother,
      child_ref_list: kids.map(ref => ({ref})),
    }
    for (const parent of [father, mother])
      if (parent) person(parent).families.push(f)
    for (const child of kids) person(child).primary_parent_family = f
  }
  family('L', 'R', 'child')
  family('Ra', 'Rb', 'R', 'sister')
  family('La', 'Lb', 'brother', 'L')
  for (const p of ['Rb', 'La', 'Ra', 'Lb']) {
    family(p + '1', p + '2', p, p + '-sibling')
    family(p + '11', null, p + '1')
  }
  return [...people.values()]
}

it.each(['L', 'R'])(
  'keeps ancestors in partner order when focused on %s',
  async focus => {
    const people = pedigree()
    if (focus === 'R') people.reverse()
    const {nodes} = await layoutRelationships(new FamilyGraph(people), focus, {
      groupAncestors: true,
    })
    const cards = nodes.filter(n => n.kind === 'person')
    for (const y of new Set(cards.map(n => n.y))) {
      const xs = cards
        .filter(n => n.y === y)
        .map(n => n.x)
        .sort((a, b) => a - b)
      for (let i = 1; i < xs.length; i++)
        expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(190)
    }
    const row = handles =>
      nodes
        .filter(n => handles.includes(n.handle))
        .sort((a, b) => a.x - b.x)
        .map(n => n.handle)
    for (const expected of [
      ['brother', 'L', 'R', 'sister'],
      [
        'La-sibling',
        'La',
        'Lb',
        'Lb-sibling',
        'Ra-sibling',
        'Ra',
        'Rb',
        'Rb-sibling',
      ],
      ['La1', 'La2', 'Lb1', 'Lb2', 'Ra1', 'Ra2', 'Rb1', 'Rb2'],
      ['La11', 'Lb11', 'Ra11', 'Rb11'],
    ])
      expect(row(expected)).toEqual(expected)
  }
)

it('preserves the original layout when grouping is disabled', async () => {
  const graph = new FamilyGraph(pedigree())
  const positions = layout => layout.nodes.map(({key, x, y}) => [key, x, y])
  const original = await layoutRelationships(graph, 'R')
  const off = await layoutRelationships(graph, 'R', {groupAncestors: false})
  expect(positions(off)).toEqual(positions(original))
})
