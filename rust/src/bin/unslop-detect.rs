fn main() {
    unslop_anything::js::quiet_throws();
    let args = unslop_anything::os_args();
    std::process::exit(unslop_anything::run_or_report(|| unslop_anything::detect::scan::main(&args)));
}
