# Android toolchain in a container, so building the APK keeps Docker as the repository's
# only prerequisite. Everything comes from official sources: Temurin for the JDK, NodeSource
# for Node and dl.google.com for the SDK.
#
# JDK 21, not 17: the Capacitor 7 plugins declare a Java 21 toolchain, and Gradle refuses
# the build rather than downgrading them.
FROM eclipse-temurin:21-jdk-jammy

# Command-line tools 13.0 — the revision that ships with Android Studio Ladybug.
ARG COMMANDLINE_TOOLS=13114758
ARG COMPILE_SDK=35
# AGP 8.7.2 resolves its own default build-tools (34.0.0) besides the compile SDK's,
# and the SDK directory is read-only at build time, so both must be present up front.
ARG BUILD_TOOLS=35.0.0
ARG EXTRA_BUILD_TOOLS=34.0.0

ENV ANDROID_HOME=/opt/android-sdk \
    ANDROID_SDK_ROOT=/opt/android-sdk \
    GRADLE_USER_HOME=/gradle \
    DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl unzip \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

RUN mkdir -p "${ANDROID_HOME}/cmdline-tools" \
    && curl -fsSL -o /tmp/cmdline-tools.zip \
        "https://dl.google.com/android/repository/commandlinetools-linux-${COMMANDLINE_TOOLS}_latest.zip" \
    && unzip -q /tmp/cmdline-tools.zip -d "${ANDROID_HOME}/cmdline-tools" \
    && mv "${ANDROID_HOME}/cmdline-tools/cmdline-tools" "${ANDROID_HOME}/cmdline-tools/latest" \
    && rm /tmp/cmdline-tools.zip

ENV PATH="${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools:${PATH}"

RUN yes | sdkmanager --licenses > /dev/null \
    && sdkmanager --install \
        "platform-tools" \
        "platforms;android-${COMPILE_SDK}" \
        "build-tools;${BUILD_TOOLS}" \
        "build-tools;${EXTRA_BUILD_TOOLS}" > /dev/null

# The build runs as the host user so the APK and Gradle caches do not come back root-owned.
RUN mkdir -p /gradle /.npm && chmod 777 /gradle /.npm
ENV npm_config_cache=/.npm

# That user still needs a passwd entry: the Capacitor CLI calls os.userInfo(), which fails
# with ENOENT for a UID the container does not know. Kept last so changing it rebuilds
# only this layer.
ARG BUILD_UID=1000
ARG BUILD_GID=1000
RUN if ! getent group "${BUILD_GID}" > /dev/null; then groupadd -g "${BUILD_GID}" builder; fi \
    && if ! getent passwd "${BUILD_UID}" > /dev/null; then \
         useradd -u "${BUILD_UID}" -g "${BUILD_GID}" -M -d /home/builder -s /bin/bash builder; \
       fi \
    && mkdir -p /home/builder \
    && chown "${BUILD_UID}:${BUILD_GID}" /home/builder
ENV HOME=/home/builder

WORKDIR /workspace
