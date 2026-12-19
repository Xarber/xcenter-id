"""Strict compiled Android OTA configuration inspection.

Read typed attributes directly from Android binary XML.
Never reconstruct XML using human-readable SDK output.

Only the expected runtime string resource is resolved
through AAPT2. Unsupported representations fail closed.
"""

import pathlib
import re
import struct
import subprocess
import zipfile


ANDROID_NS = "http://schemas.android.com/apk/res/android"
NONE = 0xFFFFFFFF

TYPE_REFERENCE = 0x01
TYPE_STRING = 0x03
TYPE_BOOLEAN = 0x12

NAME_ID = 0x01010003
VALUE_ID = 0x01010024
RESOURCE_ID = 0x01010025


def require(condition, message):
    if not condition:
        raise ValueError(message)


def u16(data, offset):
    return struct.unpack_from("<H", data, offset)[0]


def u32(data, offset):
    return struct.unpack_from("<I", data, offset)[0]


def chunk_header(data, offset, limit):
    require(
        offset + 8 <= limit,
        "Truncated Android chunk header"
    )

    kind, header, size = struct.unpack_from(
        "<HHI", data, offset
    )

    require(
        8 <= header <= size
        and size % 4 == 0
        and offset + size <= limit,
        "Invalid Android chunk boundaries"
    )

    return kind, header, size


def string_pool(chunk):
    kind, header, size = chunk_header(
        chunk, 0, len(chunk)
    )

    require(
        kind == 1 and header >= 28
        and size == len(chunk),
        "Invalid Android string pool"
    )

    count, styles, flags, start, styles_start = \
        struct.unpack_from("<IIIII", chunk, 8)

    require(
        count <= 1000000
        and header + 4 * (count + styles) <= start
        and start <= size,
        "Invalid string pool offsets"
    )

    limit = styles_start or size

    require(
        start <= limit <= size,
        "Invalid string pool data boundary"
    )

    utf8 = bool(flags & 0x100)

    def length8(position):
        require(position < limit, "Truncated UTF8 length")

        value = chunk[position]
        position += 1

        if value & 0x80:
            require(
                position < limit,
                "Truncated extended UTF8 length"
            )

            value = (
                ((value & 0x7F) << 8)
                | chunk[position]
            )

            position += 1

        return value, position

    def length16(position):
        require(
            position + 2 <= limit,
            "Truncated UTF16 length"
        )

        value = u16(chunk, position)
        position += 2

        if value & 0x8000:
            require(
                position + 2 <= limit,
                "Truncated extended UTF16 length"
            )

            value = (
                ((value & 0x7FFF) << 16)
                | u16(chunk, position)
            )

            position += 2

        return value, position

    strings = []

    for index in range(count):
        position = start + u32(
            chunk, header + index * 4
        )

        require(
            start <= position < limit,
            "String offset outside pool"
        )

        if utf8:
            units, position = length8(position)
            length, position = length8(position)

            end = position + length

            require(
                end < limit and chunk[end] == 0,
                "Invalid UTF8 string terminator"
            )

            value = chunk[position:end].decode("utf-8")

            require(
                len(value.encode("utf-16-le")) // 2 == units,
                "UTF8 string length mismatch"
            )

        else:
            units, position = length16(position)
            end = position + units * 2

            require(
                end + 2 <= limit
                and chunk[end:end + 2] == b"\0\0",
                "Invalid UTF16 string terminator"
            )

            value = chunk[position:end].decode("utf-16-le")

        strings.append(value)

    return strings


def decode_manifest(data):
    require(
        8 <= len(data) <= 8 * 1024 * 1024,
        "Invalid manifest size"
    )

    kind, header, size = chunk_header(
        data, 0, len(data)
    )

    require(
        kind == 0x0003
        and header == 8
        and size == len(data),
        "Not a complete binary Android manifest"
    )

    strings = None
    resource_map = None

    elements = []
    stack = []
    namespaces = []

    def string(index):
        if index == NONE:
            return None

        require(
            strings is not None
            and index < len(strings),
            "Invalid manifest string index"
        )

        return strings[index]

    position = header

    while position < size:
        kind, h, length = chunk_header(
            data, position, size
        )

        chunk = data[position:position + length]
        position += length

        if kind == 0x0001:
            require(
                strings is None and not elements,
                "Duplicate or misplaced string pool"
            )

            strings = string_pool(chunk)
            continue

        require(
            strings is not None,
            "Missing manifest string pool"
        )

        if kind == 0x0180:
            require(
                resource_map is None
                and not elements
                and h == 8
                and (length - h) % 4 == 0,
                "Invalid XML resource map"
            )

            resource_map = [
                u32(chunk, i)
                for i in range(h, length, 4)
            ]

            require(
                len(resource_map) <= len(strings),
                "XML resource map exceeds string pool"
            )

            continue

        require(h == 16, "Unexpected XML node header")

        if kind in (0x0100, 0x0101):
            require(
                length == h + 8,
                "Malformed namespace declaration"
            )

            namespace = (
                string(u32(chunk, h)),
                string(u32(chunk, h + 4))
            )

            if kind == 0x0100:
                namespaces.append(namespace)

            else:
                require(
                    namespaces
                    and namespaces[-1] == namespace,
                    "Unbalanced XML namespace"
                )

                namespaces.pop()

            continue

        if kind == 0x0102:
            require(
                length >= h + 20,
                "Truncated start element"
            )

            ns_index, name_index, attr_start, \
                attr_size, attr_count, id_index, \
                class_index, style_index = \
                struct.unpack_from(
                    "<IIHHHHHH", chunk, h
                )

            element = (
                string(ns_index),
                string(name_index)
            )

            require(
                element[1] is not None,
                "Missing element name"
            )

            require(
                attr_start >= 20
                and attr_size == 20
                and h + attr_start
                    + attr_count * attr_size == length,
                "Unsupported attribute layout"
            )

            attrs = {}
            resource_ids = set()

            for index in range(attr_count):
                offset = (
                    h + attr_start + index * attr_size
                )

                ns, name, raw, value_size, zero, \
                    value_type, value_data = \
                    struct.unpack_from(
                        "<IIIHBBI", chunk, offset
                    )

                require(
                    value_size == 8 and zero == 0,
                    "Invalid typed manifest value"
                )

                key = (string(ns), string(name))

                require(
                    key[1] is not None
                    and key not in attrs,
                    "Duplicate or unnamed attribute"
                )

                resource_id = (
                    resource_map[name]
                    if resource_map is not None
                    and name < len(resource_map)
                    else 0
                )

                if resource_id:
                    require(
                        resource_id not in resource_ids,
                        "Duplicate attribute resource ID"
                    )

                    resource_ids.add(resource_id)

                known = {
                    NAME_ID: (ANDROID_NS, "name"),
                    VALUE_ID: (ANDROID_NS, "value"),
                    RESOURCE_ID: (ANDROID_NS, "resource")
                }

                if resource_id in known:
                    require(
                        key == known[resource_id],
                        "Android attribute identity mismatch"
                    )

                if value_type == TYPE_STRING:
                    value = string(value_data)

                    require(
                        value is not None,
                        "Missing typed string"
                    )

                    if raw != NONE:
                        require(
                            string(raw) == value,
                            "Raw and typed strings differ"
                        )

                else:
                    value = value_data

                    if raw != NONE:
                        string(raw)

                attrs[key] = (
                    resource_id,
                    value_type,
                    value
                )

            stack.append(element)

            require(
                len(stack) <= 128,
                "Manifest nesting too deep"
            )

            elements.append((tuple(stack), attrs))

            continue

        if kind == 0x0103:
            require(
                length == h + 8,
                "Malformed end element"
            )

            element = (
                string(u32(chunk, h)),
                string(u32(chunk, h + 4))
            )

            require(
                stack and stack[-1] == element,
                "Unbalanced manifest element"
            )

            stack.pop()
            continue

        raise ValueError(
            f"Unsupported Android XML chunk: {kind:#x}"
        )

    require(
        not stack and not namespaces
        and position == size
        and resource_map is not None,
        "Incomplete binary manifest"
    )

    return elements


def typed_string(attribute, resource_id):
    require(
        attribute is not None
        and attribute[0] == resource_id
        and attribute[1] == TYPE_STRING
        and isinstance(attribute[2], str),
        "Expected typed string attribute"
    )

    return attribute[2]


def collect_metadata(elements, expected_package):
    root_path = ((None, "manifest"),)

    application_path = root_path + (
        (None, "application"),
    )

    metadata_path = application_path + (
        (None, "meta-data"),
    )

    roots = [
        attrs for path, attrs in elements
        if len(path) == 1
    ]

    require(
        len(roots) == 1
        and elements[0][0] == root_path,
        "Expected exactly one manifest root"
    )

    package = typed_string(
        roots[0].get((None, "package")), 0
    )

    require(
        package == expected_package,
        "Compiled package mismatch"
    )

    require(
        sum(
            path == application_path
            for path, _ in elements
        ) == 1,
        "Expected exactly one application"
    )

    metadata = {}
    prefix = "expo.modules.updates."

    for path, attrs in elements:
        if path != metadata_path:
            continue

        name_attr = attrs.get((ANDROID_NS, "name"))

        require(
            name_attr is not None,
            "Application metadata has no name"
        )

        name = typed_string(name_attr, NAME_ID)

        if not name.startswith(prefix):
            continue

        name = name[len(prefix):]

        require(
            name not in metadata,
            "Duplicate Expo OTA metadata: " + name
        )

        require(
            (ANDROID_NS, "resource") not in attrs,
            "Unexpected Expo android:resource metadata"
        )

        value = attrs.get((ANDROID_NS, "value"))

        require(
            value is not None
            and value[0] == VALUE_ID,
            "Missing typed Expo OTA value: " + name
        )

        metadata[name] = value

    return metadata


def runtime_resource_value(apk, sdk, resource_id):
    require(
        0x7F000000 <= resource_id <= 0x7FFFFFFF,
        "Runtime resource is not an application resource"
    )

    candidates = [
        p for p in sdk.glob("build-tools/*/aapt2")
        if p.is_file()
    ]

    require(candidates, "Android SDK AAPT2 unavailable")

    def version(path):
        return tuple(
            int(v) for v in re.findall(
                r"\d+", path.parent.name
            )
        )

    aapt2 = sorted(
        candidates,
        key=version
    )[-1]

    identifier = f"0x{resource_id:08x}"

    expected_header = (
        f"    resource {identifier} "
        "string/expo_runtime_version"
    )

    # First resolve the ID from the name-only table.
    # String contents cannot masquerade as table records.
    names = subprocess.check_output(
        [
            str(aapt2), "dump", "resources",
            "--no-values", str(apk)
        ],
        text=True,
        timeout=120
    ).splitlines()

    name_matches = [
        line for line in names
        if re.match(
            rf"^\s*resource {identifier}\b",
            line
        )
    ]

    require(
        name_matches == [expected_header],
        "Unexpected runtime resource identity"
    )

    # Require exactly one default string value and no
    # alternate locale/device-specific configurations.
    lines = subprocess.check_output(
        [
            str(aapt2), "dump", "resources",
            str(apk)
        ],
        text=True,
        timeout=120
    ).splitlines()

    positions = [
        index for index, line in enumerate(lines)
        if line == expected_header
    ]

    require(
        len(positions) == 1,
        "Ambiguous runtime resource value"
    )

    values = []

    for line in lines[positions[0] + 1:]:
        if not line.strip():
            continue

        indent = len(line) - len(line.lstrip())

        if indent <= 4:
            break

        values.append(line)

    require(
        len(values) == 1,
        "Runtime resource has alternate configurations"
    )

    match = re.fullmatch(
        r'\s{6}\(\) "([A-Za-z0-9:_-]+)"',
        values[0]
    )

    require(
        match is not None,
        "Unsupported runtime resource representation"
    )

    return match.group(1)


BOOLEAN_KEYS = {
    "ENABLED",
    "DISABLE_ANTI_BRICKING_MEASURES",
    "HAS_EMBEDDED_UPDATE",
    "CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS"
}


def metadata_value(metadata, name, apk, sdk, default=None):
    if name not in metadata:
        return default

    resource_id, kind, value = metadata[name]

    require(
        resource_id == VALUE_ID,
        "Invalid Expo value attribute identity"
    )

    if name in BOOLEAN_KEYS:
        require(
            kind == TYPE_BOOLEAN
            and value in (0, 1, 0xFFFFFFFF),
            "Expected compiled Boolean: " + name
        )

        return "true" if value else "false"

    if kind == TYPE_REFERENCE:
        require(
            name == "EXPO_RUNTIME_VERSION",
            "Unexpected OTA resource reference: " + name
        )

        return runtime_resource_value(
            apk, sdk, value
        )

    require(
        kind == TYPE_STRING
        and isinstance(value, str),
        "Expected compiled string: " + name
    )

    return value


def compiled_android_metadata(apk, expected_package):
    with zipfile.ZipFile(apk) as archive:
        require(
            archive.namelist().count(
                "AndroidManifest.xml"
            ) == 1,
            "Missing or duplicate Android manifest"
        )

        info = archive.getinfo("AndroidManifest.xml")

        require(
            8 <= info.file_size <= 8 * 1024 * 1024,
            "Invalid compiled manifest size"
        )

        data = archive.read(info)

    return collect_metadata(
        decode_manifest(data),
        expected_package
    )
