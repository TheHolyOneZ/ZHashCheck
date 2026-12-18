fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/finder.m");
        cc::Build::new()
            .file("src/finder.m")
            .flag("-fobjc-arc")
            .compile("finder_service");
        println!("cargo:rustc-link-lib=framework=AppKit");
    }
    tauri_build::build();
}
