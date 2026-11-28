import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const workerFrameworkVersion = '10.0.15'

export async function verifyWorkerFramework(directory, name, rid) {
  const [configuration, dependencies] = await Promise.all(
    ['runtimeconfig', 'deps'].map(async type => JSON.parse(await readFile(join(directory, name + '.' + type + '.json'), 'utf8'))))
  const version = configuration.runtimeOptions?.includedFrameworks?.find(framework => framework.name === 'Microsoft.NETCore.App')?.version
  const packageName = 'runtimepack.Microsoft.NETCore.App.Runtime.' + rid + '/' + workerFrameworkVersion
  if (version !== workerFrameworkVersion || !dependencies.targets?.[dependencies.runtimeTarget?.name]?.[packageName]) {
    throw new Error(name + ' must include the .NET ' + workerFrameworkVersion + ' runtime for ' + rid + '. Rebuild the worker.')
  }
}
