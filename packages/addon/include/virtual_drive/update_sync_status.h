#pragma once

inline void update_sync_status(const std::wstring& path, bool inSync)
{
    auto fileHandle = openFileHandle(path, FILE_WRITE_ATTRIBUTES, true);

    check_hresult(
        "CfSetInSyncState",
        CfSetInSyncState(
            fileHandle.get(),
            inSync ? CF_IN_SYNC_STATE_IN_SYNC : CF_IN_SYNC_STATE_NOT_IN_SYNC,
            CF_SET_IN_SYNC_FLAG_NONE,
            nullptr));

    SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATH, path.c_str(), nullptr);
}

inline napi_value update_sync_status_wrapper(napi_env env, napi_callback_info info)
{
    auto [path, inSync] = napi_extract_args<std::wstring, bool>(env, info);

    return run_async(env, "UpdateSyncStatusAsync", update_sync_status, std::move(path), inSync);
}

inline napi_value UpdateSyncStatusWrapper(napi_env env, napi_callback_info args)
{
    return NAPI_SAFE_WRAP(env, args, update_sync_status_wrapper);
}
