# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2027-01-01

### Added

- A LINE bot running on Cloudflare Workers and Cloudflare D1 that replies with a random meme when a user sends `點播` (or `點撥`), `召喚`, or `請示`. Group and multi-person chats require a `/` or `／` prefix.
- Daily repeat avoidance stored in D1: each draw skips up to the user's last 9 picks that day (Asia/Taipei). Categories with fewer than 10 images exclude fewer recent picks so a pick remains possible.
- A meme list read as CSV from a published Google Sheet and cached for 5 minutes.
- An optional LINE rich menu with three buttons: `點播`, `召喚`, and `請示`.
- A setup guide, example configuration files, and a product demo video and GitHub Pages site. The demo illustrates the bot with a **Random Picture** button.
- MIT License.
