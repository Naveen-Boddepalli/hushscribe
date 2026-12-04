# Security policy

Hushscribe's main promise is that audio and transcripts never leave the user's device, so a way to break that is the most serious kind of bug.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately through GitHub instead:

**[Report a vulnerability](https://github.com/Naveen-Boddepalli/hushscribe/security/advisories/new)**

Include what you found, how to reproduce it (browser, OS, steps or a proof of concept) and what an attacker could do with it. You should get a reply within a week. Once it's fixed, you'll be credited in the advisory unless you'd rather not be.

## What counts

- Anything that sends a user's media, transcripts, projects or preferences off the device.
- A file the user opens (audio, video or an imported project) that can run script in the app or read other projects.
- Ways to serve the user a tampered app or model, for example through the service worker's cache.
- Weaknesses in the GitHub workflows, such as a pull request that can get a write token or run code with secrets.
- Vulnerable dependencies that are actually reachable in the app. Dependabot handles routine updates, so please report only ones with a real impact.

Model accuracy problems, such as wrong words or wrong speakers, are ordinary bugs: use the [bug form](https://github.com/Naveen-Boddepalli/hushscribe/issues/new?template=bug_report.yml).

## Supported versions

Only the latest version is supported: the `main` branch, which is what [hushscribe.vercel.app](https://hushscribe.vercel.app/) serves. Installed copies update themselves the next time they're opened online.
