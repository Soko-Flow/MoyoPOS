# Applies the branch rulesets with the GitHub CLI.
# Prerequisites: gh installed and logged in (gh auth login), CodeRabbit app installed,
# files already pushed to main, and the dev branch already created.
$repo = "Soko-Flow/SokoFlows"

gh api -X POST "repos/$repo/rulesets" --input "$PSScriptRoot\rulesets\protect-main.json"
gh api -X POST "repos/$repo/rulesets" --input "$PSScriptRoot\rulesets\protect-dev.json"

# Optional: make dev the default branch (PRs target it by default)
# gh api -X PATCH "repos/$repo" -f default_branch=dev

# Check
gh api "repos/$repo/rulesets" --jq '.[] | {id, name, enforcement}'
