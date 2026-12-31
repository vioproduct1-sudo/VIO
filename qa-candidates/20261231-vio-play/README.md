# VIO Play QA source checkpoint — HOLD

Base: fc6a391ab599b92b0635e0cb6a65fa420c49b6d1.
This branch preserves the nine integrated, independently locally checked VIO Play changes (R01, R05, R06, R08, R13, R14, R16, R20, R22).
**Not a release, not a signed APK/IPK, not ready to merge to main.**

The applicable common player changes are applied to `vio-play/player/`.
The exact Android 1.4.56 / LG 1.4.54 staged source improvements are preserved as numbered Git patch segments. They are intentionally not applied to the different common player source or to released packages.
Concatenate the seven numbered files to reconstruct the exact integrated patch:
    
    cat 0*.patch > VI-R21-final.patch
    sha256sum VI-R21-final.patch

Expected SHA-256: e8019adb4d4488674077cd7b059557144c4125f243da8c506df42424b15df9cf.
The patch applies with `git apply -p2` inside a disposable tree of the exact official clean resources named android, lg and shared; it is not directly applicable to repository root.
Existing quoted-comma M3U defect remains; independent QA self-contained fixture, full platform build, signature, actual TV/decoder and rollback remain pending. No production deployment. No credentials, profiles, private test records or QA logs included.
