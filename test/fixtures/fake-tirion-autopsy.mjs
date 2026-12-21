import fs from 'node:fs';
import path from 'node:path';

async function main() {
  const args = process.argv.slice(2);
  const jsonOutput = args.includes('--json');
  const cmd = args[0];
  const subcmd = args[1];

  if (cmd === 'worktree' && subcmd === 'add') {
    let slug = '';
    let branch = '';
    let from = '';

    for (let i = 2; i < args.length; i++) {
      if (args[i] === '--branch' && args[i + 1]) {
        branch = args[i + 1];
        i++;
      } else if (args[i] === '--from' && args[i + 1]) {
        from = args[i + 1];
        i++;
      } else if (!args[i].startsWith('-') && !slug) {
        slug = args[i];
      }
    }

    if (!slug) {
      console.error('Missing slug');
      process.exit(1);
    }

    const root = process.env.FAKE_TIRION_WORKTREE_ROOT || fs.mkdtempSync(path.join(path.resolve('.'), 'wt-root-'));
    const source = process.env.FAKE_TIRION_SOURCE || process.cwd();
    const dest = path.join(root, slug);

    fs.mkdirSync(dest, { recursive: true });

    function copyRecursive(src, dst) {
      const entries = fs.readdirSync(src, { withFileTypes: true });
      for (const entry of entries) {
        const name = entry.name;
        if (name === 'node_modules' || name === '.git' || name === 'runs' || name === 'reports') {
          continue;
        }
        const srcPath = path.join(src, name);
        const dstPath = path.join(dst, name);
        if (entry.isDirectory()) {
          fs.mkdirSync(dstPath, { recursive: true });
          copyRecursive(srcPath, dstPath);
        } else if (entry.isFile()) {
          fs.copyFileSync(srcPath, dstPath);
        }
      }
    }

    if (fs.existsSync(source)) {
      copyRecursive(source, dest);
    }

    const assignedBranch = branch || `tirion/${slug}`;
    const result = {
      schema: 1,
      command: 'worktree.add',
      data: {
        worktrees: [
          {
            slug,
            status: 'ready',
            branch: assignedBranch,
            path: dest,
            start_commit: 'abc123',
            error: null
          }
        ]
      }
    };

    if (jsonOutput) {
      console.log(JSON.stringify(result));
    } else {
      console.log(JSON.stringify(result));
    }
    process.exit(0);
  } else if (cmd === 'worktree' && subcmd === 'list') {
    const result = { schema: 1, command: 'worktree.list', data: { worktrees: [] } };
    console.log(JSON.stringify(result));
    process.exit(0);
  } else if (cmd === 'worktree' && subcmd === 'remove') {
    const result = { schema: 1, command: 'worktree.remove', data: { removed: true } };
    console.log(JSON.stringify(result));
    process.exit(0);
  } else {
    console.log(JSON.stringify({ schema: 1, error: 'Unknown command' }));
    process.exit(0);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
