// Used by the panel and by the settings page.
const QUESTION = 'Walk me through your changes in {files}.'

// Version 1.0 kept only what was reviewed.
const read = (value) => ({ seen: {}, question: QUESTION, skip: [], ...(value?.seen ? value : { seen: value ?? {} }) })

// "*" stands for anything. A name without a folder counts in every folder.
function leftOut(path, pattern) {
  const words = pattern.split('*').map((w) => w.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`^${words.join('.*')}$`).test(pattern.includes('/') ? path : path.split('/').pop())
}
