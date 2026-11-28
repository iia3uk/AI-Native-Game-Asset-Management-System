import { app } from 'electron'

const first = app.isPackaged ? 1 : 2
if (process.argv[first] === '--defold-editor') {
  let response
  try {
    const { runDefoldEditorCommand } = await import('./defold/editor-command.mjs')
    const result = await runDefoldEditorCommand(process.argv.slice(first + 1), {
      executable: process.execPath, launchArgs: app.isPackaged ? [] : [app.getAppPath()],
    })
    response = { ok: true, result }
  } catch (error) {
    response = { ok: false, error: error.message }
  }
  await new Promise(resolve => process.stdout.write(JSON.stringify(response) + '\n', resolve))
  app.exit()
} else {
  void import('./bootstrap.mjs').then(({ startDesktop }) => startDesktop()).catch(async error => {
    const { showDesktopFailure } = await import('./window/failure.mjs')
    showDesktopFailure(error)
    app.exit(1)
  })
}
