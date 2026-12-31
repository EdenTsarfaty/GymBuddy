const fs = require('node:fs')
const path = require('node:path')

const ENV_PATH = path.join(__dirname, '..', '.env')

// Updates (or adds) a KEY=value line in .env and applies it to the running
// process immediately. Only for settings that are read from process.env each
// time they're used, so no restart is needed.
function setEnvKey(envKey, value) {
  let content = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : ''
  const line = `${envKey}=${value}`
  const regex = new RegExp(`^${envKey}=.*$`, 'm')
  if (regex.test(content)) {
    content = content.replace(regex, () => line)
  } else {
    if (content && !content.endsWith('\n')) content += '\n'
    content += `${line}\n`
  }
  fs.writeFileSync(ENV_PATH, content, 'utf8')
  process.env[envKey] = value
}

module.exports = { setEnvKey }
