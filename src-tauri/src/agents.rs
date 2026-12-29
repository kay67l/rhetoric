//! What the app has to know about the agents' own programs: which version is
//! installed, and how each one runs a single job in the background.

use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// PATH with the places where installers put agents, so that one installed a moment ago is found.
pub fn path() -> String {
    #[cfg(windows)]
    {
        // Read again from the registry by portable-pty; the app's own copy is as old as the app's start.
        portable_pty::CommandBuilder::new("cmd").get_env("PATH").map(|p| p.to_string_lossy().into_owned()).unwrap_or_default()
    }
    #[cfg(not(windows))]
    {
        let path = std::env::var("PATH").unwrap_or_default();
        match std::env::var("HOME") {
            Ok(home) => format!("{home}/.local/bin:{home}/.opencode/bin:{home}/.npm-global/bin:{path}"),
            Err(_) => path,
        }
    }
}

/// A command as the user would type it, with extra arguments, in no window.
pub fn command(line: &str, args: &[String]) -> Command {
    #[cfg(windows)]
    let mut c = {
        use std::os::windows::process::CommandExt;
        let mut c = Command::new("cmd");
        c.raw_arg("/C").raw_arg(line).args(args).creation_flags(0x08000000); // the line may hold options of its own
        c
    };
    #[cfg(not(windows))]
    let mut c = {
        let shell = std::env::var("SHELL").ok().filter(|s| !s.is_empty()).unwrap_or_else(|| "/bin/bash".into());
        let quoted: Vec<String> = args.iter().map(|a| format!("'{}'", a.replace('\'', "'\\''"))).collect();
        let mut c = Command::new(shell);
        c.args(["-l", "-c", &format!("{line} {}", quoted.join(" "))]);
        c
    };
    c.env("PATH", path());
    c
}

/// "opencode v2.7.0" → 2, "1.19.6" → 1
fn major(text: &str) -> Option<u32> {
    text.split_whitespace().find_map(|w| {
        let (first, rest) = w.trim_start_matches('v').split_once('.')?;
        rest.starts_with(|c: char| c.is_ascii_digit()).then(|| first.parse().ok())?
    })
}

/// The major version of an agent, or nothing when it is not installed or doesn't say in time.
pub fn version(line: &str) -> Option<u32> {
    let mut child = command(line, &["--version".into()]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if start.elapsed() < Duration::from_secs(12) => std::thread::sleep(Duration::from_millis(25)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let mut out = String::new();
    child.stdout.take()?.read_to_string(&mut out).ok()?;
    major(&out)
}

pub struct Job {
    pub args: Vec<String>,
    pub envs: Vec<(&'static str, String)>,
}

/// One job without a window: the agent may read and edit files in its folder, and nothing else. No commands.
pub fn job(kind: &str, prompt: &str, line: &str) -> Result<Job, String> {
    let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    match kind {
        "claude" => Ok(Job { args: args(&["-p", prompt, "--permission-mode", "acceptEdits", "--allowedTools", "Read,Write,Edit,Glob,Grep", "--output-format", "text"]), envs: vec![] }),
        // agy -p runs in auto mode: edits inside the workspace are applied, other tools are refused.
        "antigravity" => Ok(Job { args: args(&["-p", prompt]), envs: vec![] }),
        // Each OpenCode ignores the other one's rules without a word, so never guess which one it is.
        "opencode" => match version(line) {
            Some(1) => Ok(Job {
                args: args(&["run", prompt]),
                envs: vec![("OPENCODE_PERMISSION", r#"{"edit":"allow","read":"allow","bash":"deny","webfetch":"deny","external_directory":"deny"}"#.into())],
            }),
            // --standalone: a server that already runs for the user would not see these rules.
            Some(_) => Ok(Job { args: args(&["run", "--standalone", "--agent", "build", prompt]), envs: vec![("OPENCODE_CONFIG_CONTENT", opencode_rules().to_string())] }),
            None => Err("OpenCode didn't say which version it is, so it wasn't started.".into()),
        },
        other => Err(format!("{other} has no background mode")),
    }
}

/// OpenCode 2: the last rule that fits wins. Said twice, because rules the user gave the "build" agent come after the general ones.
fn opencode_rules() -> serde_json::Value {
    let rule = |action: &str, resource: &str, effect: &str| serde_json::json!({ "action": action, "resource": resource, "effect": effect });
    let rules = serde_json::json!([
        rule("*", "*", "deny"),
        rule("read", "*", "allow"),
        rule("read", "*.env", "deny"),
        rule("read", "*.env.*", "deny"),
        rule("edit", "*", "allow"),
        rule("glob", "*", "allow"),
        rule("grep", "*", "allow"),
    ]);
    serde_json::json!({ "permissions": rules, "agents": { "build": { "permissions": rules } } })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_versions() {
        assert_eq!(major("opencode v2.7.0\n"), Some(2));
        assert_eq!(major("1.19.6"), Some(1));
        assert_eq!(major("2.1.90 (Claude Code)"), Some(2));
        assert_eq!(major("command not found."), None);
        assert_eq!(major(""), None);
    }

    #[cfg(unix)]
    #[test]
    fn opencode_gets_the_rules_of_its_version() {
        let one = job("opencode", "make cards", "echo 1.19.6; true").unwrap();
        assert_eq!(one.args, ["run", "make cards"]);
        assert_eq!(one.envs[0].0, "OPENCODE_PERMISSION");
        let two = job("opencode", "make cards", "echo opencode v2.7.0; true").unwrap();
        assert_eq!(two.args, ["run", "--standalone", "--agent", "build", "make cards"]);
        let rules: serde_json::Value = serde_json::from_str(&two.envs[0].1).unwrap();
        assert_eq!(rules["permissions"][0], serde_json::json!({ "action": "*", "resource": "*", "effect": "deny" }));
        assert!(job("opencode", "make cards", "true").is_err());
    }
}
