# Working on Humwave together

The code lives at https://github.com/sanyyamsandhu26/humwave (private: only invited people can see it).

## One-time setup (each person)

1. Make a free GitHub account and accept the repository invite (it arrives by email and at github.com/notifications).
2. Install Git (https://git-scm.com) and, optionally, GitHub CLI (https://cli.github.com).
3. Get the code:
   ```
   git clone https://github.com/sanyyamsandhu26/humwave.git
   ```
4. Run it: Windows, double-click `start.bat`. Mac, in the folder run `python3 -m http.server 5173` and open http://localhost:5173.

The easiest way is to open the folder in Claude Code and ask it to do these steps for you.

## Every time you work

1. **Get the latest** before you start: `git pull`
2. **Make a branch** for your change: `git switch -c my-change-name`
3. Work (with Claude or by hand), then **save a snapshot**: `git add -A` then `git commit -m "what you changed"`
4. **Send it up**: `git push -u origin my-change-name`
5. **Open a pull request** on GitHub (or `gh pr create`). The other person looks at it and merges it into `main`.

Rule of thumb: don't both edit the same file at the same time. Split the work (see "Who owns what" in PLAN.md).

## Sharing songs (no code)

File → Save project file gives a `.humwave.json` file. Send it any way you like; the other person opens it with File → Open project file.
