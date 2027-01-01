export const maxGenerations = 12
export const generations = (value, fallback) =>
  Number.isInteger(value) && value >= 1 && value <= maxGenerations
    ? value
    : fallback

export function viewSettings(config) {
  return {
    ancestors: generations(config.ancestors, 3),
    descendants: generations(config.descendants, 2),
    nameDisplayFormat:
      config.nameDisplayFormat === 'Given Name First'
        ? 'Given Name First'
        : 'Surname First',
    groupAncestors: config.groupAncestors !== false,
    expandPartner: config.expandPartner !== false,
  }
}

export function pedigreeUrl(grampsId, values, lang) {
  const rules = {
    function: 'or',
    rules: [
      {
        name: 'IsLessThanNthGenerationAncestorOf',
        values: [grampsId, values.ancestors + 1],
      },
      {
        name: 'IsLessThanNthGenerationDescendantOf',
        values: [grampsId, values.descendants + 1],
      },
    ],
  }
  return (
    '/api/people/?rules=' +
    encodeURIComponent(JSON.stringify(rules)) +
    '&locale=' +
    encodeURIComponent(lang || 'en') +
    '&profile=self&extend=event_ref_list,primary_parent_family,family_list,parent_family_list'
  )
}
