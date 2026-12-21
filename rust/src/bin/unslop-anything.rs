fn main() {
    unslop_anything::js::quiet_throws();
    let args: Vec<String> = std::env::args_os().skip(1).map(|a| a.to_string_lossy().into_owned()).collect();
    std::process::exit(unslop_anything::run_or_report(|| unslop_anything::cli::install_main(args)));
}
