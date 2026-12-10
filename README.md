# Vasir

Vasir installs reusable skills for Codex and Claude into your project.

## Install

With Git, npm, and Node.js 20.10+ (or 18.20.x) installed, run this once on your machine:

```sh
npm install -g "git+https://github.com/kosta-blank/vasirml.git#main"
```

From the root of the Git project where you want skills, run:

```sh
vasir init
```

This installs the 21 base skills (Tier A) into `.agents/skills/`.

Start a Codex or Claude session in that project and describe what you want to build. The agent uses `grill-me` to ask one question at a time before drafting the spec. If your brief already settles the important choices, or you ask to skip the interview, it proceeds directly.

## Add groups

Add frontend and backend together, or use either flag on its own:

```sh
vasir add --group frontend --group backend
```

You can add groups later in any order. Vasir skips identical installed skills, adds the missing ones, and flags local edits for review.

To see what else is available:

```sh
vasir groups           # List the groups
vasir skills frontend  # See the skills in one group
```

To install the entire catalog in this project:

```sh
vasir add all
```

## Everyday commands

| To… | Run |
| --- | --- |
| See what the project tracks | `vasir status` |
| Add one skill | `vasir add code-auditing` |
| Preview skill updates | `vasir update --dry-run` |
| Apply updates from the installed CLI | `vasir update` |

## Further reading

- [Installation, tiers, and project removal](docs/installation.md)
- [Skill catalog and group membership](docs/catalog.md)
- [Project instructions and profiles, including iOS](docs/example-agents.md)
- [CLI reference](docs/cli-reference.md) and [troubleshooting](docs/troubleshooting.md)
- [Create a skill](docs/create-your-first-skill.md) or [configure model routing](docs/project-model-routing.md)

Vasir copyright © 2026 Erik Hazzard. [MIT license](LICENSE) · [Project provenance](PROVENANCE.md)
