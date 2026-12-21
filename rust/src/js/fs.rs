use std::io;
use std::path::Path;

pub fn code(e: &io::Error) -> &'static str {
    match e.raw_os_error() {
        Some(1) => "EPERM",
        Some(2) => "ENOENT",
        Some(5) => "EIO",
        Some(9) => "EBADF",
        Some(13) => "EACCES",
        Some(16) => "EBUSY",
        Some(17) => "EEXIST",
        Some(18) => "EXDEV",
        Some(20) => "ENOTDIR",
        Some(21) => "EISDIR",
        Some(22) => "EINVAL",
        Some(24) => "EMFILE",
        Some(28) => "ENOSPC",
        Some(30) => "EROFS",
        Some(62) => "ELOOP",
        Some(63) => "ENAMETOOLONG",
        Some(66) => "ENOTEMPTY",
        _ => match e.kind() {
            io::ErrorKind::NotFound => "ENOENT",
            io::ErrorKind::PermissionDenied => "EACCES",
            io::ErrorKind::AlreadyExists => "EEXIST",
            io::ErrorKind::NotADirectory => "ENOTDIR",
            io::ErrorKind::IsADirectory => "EISDIR",
            io::ErrorKind::DirectoryNotEmpty => "ENOTEMPTY",
            _ => "EIO",
        },
    }
}

fn description(code: &str) -> &'static str {
    match code {
        "EPERM" => "operation not permitted",
        "ENOENT" => "no such file or directory",
        "EIO" => "i/o error",
        "EBADF" => "bad file descriptor",
        "EACCES" => "permission denied",
        "EBUSY" => "resource busy or locked",
        "EEXIST" => "file already exists",
        "EXDEV" => "cross-device link not permitted",
        "ENOTDIR" => "not a directory",
        "EISDIR" => "illegal operation on a directory",
        "EINVAL" => "invalid argument",
        "EMFILE" => "too many open files",
        "ENOSPC" => "no space left on device",
        "EROFS" => "read-only file system",
        "ELOOP" => "too many symbolic links encountered",
        "ENAMETOOLONG" => "name too long",
        "ENOTEMPTY" => "directory not empty",
        _ => "unknown error",
    }
}

pub fn message(e: &io::Error, syscall: &str, path: &Path, dest: Option<&Path>) -> String {
    let c = code(e);
    let mut m = format!("{c}: {}, {syscall} '{}'", description(c), path.display());
    if let Some(d) = dest {
        m.push_str(&format!(" -> '{}'", d.display()));
    }
    m
}

pub fn read_utf8(path: &Path) -> io::Result<String> {
    let bytes = std::fs::read(path)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

pub fn read_u16(path: &Path) -> io::Result<super::S> {
    Ok(super::s(&read_utf8(path)?))
}

pub fn exists(path: &Path) -> bool {
    std::fs::metadata(path).is_ok()
}

pub fn realpath(path: &Path) -> io::Result<std::path::PathBuf> {
    std::fs::canonicalize(path)
}

pub fn rm_rf(path: &Path) {
    match std::fs::symlink_metadata(path) {
        Ok(m) if m.is_dir() => {
            let _ = std::fs::remove_dir_all(path);
        }
        Ok(_) => {
            let _ = std::fs::remove_file(path);
        }
        Err(_) => {}
    }
}

pub fn copy_tree(src: &Path, dest: &Path) -> io::Result<()> {
    let meta = std::fs::symlink_metadata(src)?;
    if meta.file_type().is_symlink() {
        let target = std::fs::read_link(src)?;
        #[cfg(unix)]
        std::os::unix::fs::symlink(target, dest)?;
        return Ok(());
    }
    if meta.is_dir() {
        std::fs::create_dir_all(dest)?;
        let mut entries: Vec<_> = std::fs::read_dir(src)?.collect::<Result<_, _>>()?;
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            copy_tree(&e.path(), &dest.join(e.file_name()))?;
        }
        std::fs::set_permissions(dest, meta.permissions())?;
        return Ok(());
    }
    std::fs::copy(src, dest)?;
    Ok(())
}

pub fn home_dir() -> Option<String> {
    match std::env::var_os("HOME") {
        Some(h) => Some(h.to_string_lossy().into_owned()),
        None => std::env::home_dir().map(|p| p.to_string_lossy().into_owned()),
    }
}

pub fn read_dir_sorted(path: &Path) -> io::Result<Vec<std::fs::DirEntry>> {
    let mut entries: Vec<_> = std::fs::read_dir(path)?.collect::<Result<_, _>>()?;
    entries.sort_by(|a, b| {
        use std::os::unix::ffi::OsStrExt;
        a.file_name().as_bytes().cmp(b.file_name().as_bytes())
    });
    Ok(entries)
}
