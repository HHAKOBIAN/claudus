const $ = (id) => document.getElementById(id)

claudus.load().then((value) => {
  const { question, skip } = read(value)
  $('question').value = question
  $('skip').value = skip.join(', ')
})
$('save').onclick = async () => {
  // The panel can have kept something in the meantime.
  const { seen } = read(await claudus.load())
  await claudus.save({ seen, question: $('question').value.trim() || QUESTION, skip: $('skip').value.split(',').map((s) => s.trim()).filter(Boolean) })
  claudus.toast('Saved.')
}
