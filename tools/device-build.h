// Force-include in every device translation unit only.
#if defined(KADR_CROSS) || defined(KADR_STORE_TEST) || defined(KADR_SIM_TEST) || defined(KADR_MEDIA_TEST) || defined(KADR_SITE_FIXTURE)
#error Test flags are forbidden in the device build
#endif
#include <TargetConditionals.h>
#if !TARGET_OS_IOS || TARGET_OS_SIMULATOR || !defined(__arm64__)
#error Expected arm64 iPhoneOS
#endif
