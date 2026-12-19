export function isMainRelease(environment){
  return environment.GITHUB_ACTIONS==='true'&&
    environment.GITHUB_REF==='refs/heads/main'&&
    environment.GITHUB_WORKFLOW_REF===environment.GITHUB_REPOSITORY+'/.github/workflows/production-release.yml@refs/heads/main'&&
    ['push','workflow_dispatch'].includes(environment.GITHUB_EVENT_NAME);
}
