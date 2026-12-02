# Editor example

This is an example client application that consumes `@blocknote/react`.

The GitHub Pages preview link opens the browser test report on same-repository
PRs by default. To try the playground there, add the `playground-preview` label,
then push a commit or edit the PR description to trigger a fresh build. The same
link opens the playground, with the browser test report available at `e2e/`
when CI produces one. Remove the label and trigger a fresh build to switch back
to a report-only preview. Closing the PR removes the whole preview.

Keep the trial to a few PRs at a time: GitHub Pages shares its 1 GB site limit
with the browser test reports, and each playground build is about 59 MiB.
