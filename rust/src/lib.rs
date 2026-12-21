pub mod cli;
pub mod detect;
pub mod hook;
pub mod js;
pub mod record;

pub fn os_args() -> Vec<js::S> {
    std::env::args_os().skip(1).map(|a| js::s(&a.to_string_lossy())).collect()
}

pub fn run_or_report(f: impl FnOnce() -> i32) -> i32 {
    match js::try_js(f) {
        Ok(code) => {
            use std::io::Write;
            let _ = std::io::stdout().flush();
            code
        }
        Err(message) => {
            eprintln!("Error: {message}");
            1
        }
    }
}
