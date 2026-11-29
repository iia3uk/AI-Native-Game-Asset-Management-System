import { importerLabel } from '../language.js'
import { unityMaterialIssue } from '../unity-materials.js'
import { commonIssues } from './common.js'
import { iostoreIssues } from './iostore.js'
import { unrealIssues } from './unreal.js'

const issues = { ...commonIssues, ...iostoreIssues, ...unrealIssues }

export const describeIssue = issue => importerLabel(issues, issue) ?? unityMaterialIssue(issue) ?? issue
