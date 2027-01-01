import {zoomTransform} from 'd3-zoom'
import {chartSvgDocument} from '../src/charts/svgExport.js'
import {it, expect} from 'vitest'
import {NavigatorChart} from '../src/charts/NavigatorChart.js'
import {layoutRelationships} from '../src/charts/layout/relationshipLayout.js'
import {FamilyGraph} from '../src/charts/model/FamilyGraph.js'

const childRef = (ref, frel = 'Birth', mrel = 'Birth') => ({ref, frel, mrel})

const family = (handle, father, mother, children, type = 'Married') => ({
  handle,
  gramps_id: `F_${handle}`,
  type,
  father_handle: father,
  mother_handle: mother,
  child_ref_list: children,
})

const person = (handle, extended = {}) => ({
  handle,
  gramps_id: `I_${handle}`,
  profile: {gramps_id: `I_${handle}`, name_surname: handle},
  extended: {families: [], ...extended},
})

const fFM = family('fFM', 'F', 'M', [childRef('R')])
const fRS = family('fRS', 'R', 'S', [childRef('K')], 'Unknown')
const fRT = family('fRT', 'R', 'T', [childRef('L')])
const graph = new FamilyGraph([
  person('R', {
    primary_parent_family: fFM,
    families: [fRS, fRT],
  }),
  person('F', {families: [fFM]}),
  person('M', {families: [fFM]}),
  person('S', {families: [fRS]}),
  person('T', {families: [fRT]}),
  person('K', {primary_parent_family: fRS}),
  person('L', {primary_parent_family: fRT}),
])

const size = {bboxWidth: 3000, bboxHeight: 2000}

const nodeWithKey = (chart, key) =>
  [...chart.node.querySelectorAll('.node')].find(
    node => node.__data__.key === key
  )

const click = node =>
  node.dispatchEvent(new MouseEvent('click', {bubbles: true}))

it('opens navigator actions without changing focus when a card is clicked', async () => {
  const chart = new NavigatorChart()
  const chosen = []
  const focused = []
  chart.node.addEventListener('pedigree:person-selected', e =>
    focused.push(e.detail.grampsId)
  )
  chart.update(await layoutRelationships(graph, 'R'), {
    ...size,

    choose: relative => chosen.push(relative.handle),
    focus: relative => focused.push(relative.handle),
  })
  click(nodeWithKey(chart, 'person:T'))
  expect(chosen).toEqual(['T'])
  expect(focused).toEqual([])
  nodeWithKey(chart, 'person:T').dispatchEvent(
    new MouseEvent('dblclick', {bubbles: true})
  )
  expect(focused).toEqual(['T'])
})

it('marks unseen parents and children at both limits of the navigator', async () => {
  const chart = new NavigatorChart()
  const partial = new FamilyGraph([
    person('R', {primary_parent_family: fFM, families: [fRS]}),
    person('S', {families: [fRS]}),
  ])
  chart.update(await layoutRelationships(partial, 'R'), {
    ...size,
  })
  const card = nodeWithKey(chart, 'person:R')
  expect(card.querySelector('.branch-parents')).toBeTruthy()
  expect(card.querySelector('.branch-children')).toBeTruthy()
  expect(card.querySelector('.branch-partner')).toBeNull()
  chart.update(await layoutRelationships(graph, 'R'), {
    ...size,
  })
  expect(
    nodeWithKey(chart, 'person:R').querySelector('.branch-hint')
  ).toBeNull()
})

it('omits the upper dot on a drawn parent line even with a hidden co-parent', async () => {
  const chart = new NavigatorChart()
  const parents = family('parents', 'R', 'hidden', [
    childRef('K'),
    childRef('L'),
  ])
  const other = family('other', 'L', 'partner', [childRef('child')])
  const rows = [
    person('R', {families: [parents]}),
    person('K', {primary_parent_family: parents}),
    {
      ...person('L', {primary_parent_family: parents, families: [other]}),
      navigatorSibling: true,
    },
  ]
  const layout = await layoutRelationships(new FamilyGraph(rows), 'R')
  expect(
    layout.links
      .filter(link => link.points.length)
      .map(link => link.target.handle)
      .sort()
  ).toEqual(['K', 'L'])
  chart.update(layout, size)
  for (const key of ['person:K', 'person:L'])
    expect(nodeWithKey(chart, key).querySelector('.branch-parents')).toBeNull()
  const sibling = nodeWithKey(chart, 'person:L')
  expect(sibling.querySelector('.branch-partner')).toBeTruthy()
  expect(sibling.querySelector('.branch-children')).toBeTruthy()
  expect(
    nodeWithKey(chart, 'person:R').querySelector('.branch-partner')
  ).toBeTruthy()
})

it('keeps the standard add button separate from navigator selection', async () => {
  const chart = new NavigatorChart()
  const events = []
  chart.node.addEventListener('add-new-person-relation', e =>
    events.push(e.detail.handle)
  )
  const layout = await layoutRelationships(graph, 'R')
  chart.update(layout, {...size, canEdit: true})
  expect(chart.node.querySelectorAll('.navigator-selected')).toHaveLength(0)
  expect(
    nodeWithKey(chart, 'person:R').querySelector('.person-card').style.outline
  ).toBe('')
  chart.update(layout, {
    ...size,

    selectedHandle: 'T',
    canEdit: true,
    choose: () => events.push('select'),
    focus: relative => events.push('focus:' + relative.handle),
  })
  expect(
    chart.node.querySelectorAll('.navigator-selected .navigator-focus')
  ).toHaveLength(1)
  expect(
    chart.node.querySelectorAll('.navigator-selected .add-person-btn')
  ).toHaveLength(1)
  const outline = nodeWithKey(chart, 'person:T').querySelector(
    '.person-card .navigator-outline'
  )
  expect(outline.getAttribute('rx')).toBe('10')
  expect(outline.getAttribute('stroke')).toBe('var(--navigator-selection)')
  expect(outline.getAttribute('stroke-dasharray')).toBe('5 4')
  expect(chart.node.querySelectorAll('.navigator-outline')).toHaveLength(1)
  const other = nodeWithKey(chart, 'person:R')
  expect(other.classList.contains('navigator-selected')).toBe(false)
  expect(other.querySelector('.navigator-focus')).toBeNull()
  expect(other.querySelector('.add-person-btn')).toBeTruthy()
  const selectedCard = nodeWithKey(chart, 'person:T')
  expect(
    selectedCard.querySelector('.navigator-focus').getAttribute('transform')
  ).toBe('translate(81,31)')
  expect(
    selectedCard.querySelector('.add-person-btn').getAttribute('transform')
  ).toBe('translate(81,-31)')
  click(selectedCard.querySelector('.add-person-btn'))
  expect(events).toEqual(['T'])
  click(nodeWithKey(chart, 'person:T').querySelector('.navigator-focus'))
  expect(events).toEqual(['T', 'focus:T'])
})

it('keeps the shadow on the focused person independently of selection', async () => {
  const chart = new NavigatorChart()
  const layout = await layoutRelationships(graph, 'R')
  const card = handle =>
    nodeWithKey(chart, 'person:' + handle).querySelector('.person-card')
  for (const selectedHandle of [undefined, 'T', 'R', undefined]) {
    chart.update(layout, {...size, selectedHandle})
    expect(card('R').style.filter).toContain('drop-shadow')
    expect(card('T').style.filter).toBe('')
    expect(chart.node.querySelectorAll('.navigator-outline')).toHaveLength(
      selectedHandle ? 1 : 0
    )
    if (selectedHandle)
      expect(
        card(selectedHandle)
          .querySelector('.navigator-outline')
          .getAttribute('stroke-dasharray')
      ).toBe('5 4')
  }
  chart.update(await layoutRelationships(graph, 'T'), size)
  expect(card('R').style.filter).toBe('')
  expect(card('T').style.filter).toContain('drop-shadow')
})

it('scales the rounded selection with small sibling cards and clears it on deselection', async () => {
  const chart = new NavigatorChart()
  const layout = await layoutRelationships(graph, 'R')
  const sibling = layout.nodes.find(n => n.handle === 'T')
  sibling.person = {...sibling.person, navigatorSibling: true}
  chart.update(layout, {...size, selectedHandle: 'T'})
  const outline = chart.node.querySelector('.navigator-outline')
  expect(outline.parentNode.getAttribute('transform')).toContain('scale(0.6)')
  expect(
    nodeWithKey(chart, 'person:T')
      .querySelector('.navigator-focus')
      .getAttribute('transform')
  ).toBe('translate(48,-2)')
  chart.update(layout, {...size})
  expect(chart.node.querySelector('.navigator-outline')).toBeNull()
})

it.each([true, false])(
  'opens the exact union in the navigator with canEdit=%s',
  async canEdit => {
    const chart = new NavigatorChart()
    const selected = []
    chart.update(await layoutRelationships(graph, 'R'), {
      ...size,

      canEdit,
      chooseFamily: family => selected.push(family.gramps_id),
    })
    for (const key of ['family:fRS', 'family:fRT'])
      click(nodeWithKey(chart, key).querySelector('.family-chip'))
    expect(selected).toEqual(['F_fRS', 'F_fRT'])
  }
)

it('embeds portraits in exports without exposing thumbnail URLs or edit controls', async () => {
  const layout = await layoutRelationships(graph, 'R')
  const image = 'data:image/png;base64,AAAA'
  const svg = await chartSvgDocument(
    NavigatorChart,
    layout,
    {
      canEdit: true,
      getImageUrl: node =>
        'https://example.invalid/' + node.handle + '?token=private',
    },
    {
      fetchImage: async url => {
        if (url.includes('/R?')) return image
        throw new Error('missing')
      },
    }
  )
  expect(svg).toContain(image)
  expect(svg).not.toContain('example.invalid')
  expect(svg).not.toContain('navigator-focus')
  expect(svg).not.toContain('drop-shadow')
  expect(svg).not.toContain('add-person-btn')
})

it.each(['background', 'card'])(
  'pans from the %s and pinches without selecting a person',
  async start => {
    const chart = new NavigatorChart()
    const chosen = []
    chart.update(await layoutRelationships(graph, 'R'), {
      ...size,
      choose: person => chosen.push(person),
    })
    const svg = chart.node
    // happy-dom's SVGPoint lacks matrixTransform. Use a 1:1 screen mapping.
    svg.createSVGPoint = () => ({
      matrixTransform() {
        return this
      },
    })
    const target =
      start === 'card'
        ? nodeWithKey(chart, 'person:R').querySelector('rect')
        : svg
    const touch = (identifier, clientX, clientY) => ({
      identifier,
      clientX,
      clientY,
      target,
    })
    function send(type, touches, changedTouches = touches) {
      const event = new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches,
        changedTouches,
      })
      target.dispatchEvent(event)
      return event.defaultPrevented
    }
    const a = touch(1, 10, 20)
    const b = touch(1, 60, 50)
    const c = touch(2, 110, 50)
    const d = touch(2, 160, 50)
    const before = zoomTransform(svg)
    send('touchstart', [a])
    expect(send('touchmove', [b])).toBe(true)
    expect(zoomTransform(svg).x).toBeCloseTo(before.x + 50)
    expect(zoomTransform(svg).y).toBeCloseTo(before.y + 30)
    send('touchstart', [b, c], [c])
    expect(send('touchmove', [b, d], [d])).toBe(true)
    expect(zoomTransform(svg).k).toBeCloseTo(before.k * 2)
    send('touchend', [b], [d])
    send('touchend', [], [b])
    expect(chosen).toEqual([])
  }
)
