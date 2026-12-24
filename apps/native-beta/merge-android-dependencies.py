#!/usr/bin/env python3
"""Merge manifest components and list R.java packages from pinned AAR dependencies."""

import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ANDROID = "{http://schemas.android.com/apk/res/android}"
TOOLS = "{http://schemas.android.com/tools}"
ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
ET.register_namespace("tools", "http://schemas.android.com/tools")

source = Path(sys.argv[1])
dependency_dir = Path(sys.argv[2])
output = Path(sys.argv[3])
manifest = ET.parse(source).getroot()
application = next((node for node in manifest if node.tag == "application"), None)
if application is None:
    raise SystemExit("Android app manifest has no <application> element")
app_package = manifest.get("package", "")
packages = set()

def identity(node):
    return node.tag, node.get(ANDROID + "name", node.get("name", ""))

def add_or_merge(parent, incoming):
    key = identity(incoming)
    existing = next((node for node in parent if identity(node) == key), None)
    if existing is None:
        parent.append(incoming)
        return
    for name, value in incoming.attrib.items():
        if name.startswith(TOOLS):
            continue
        old = existing.get(name)
        if old is not None and old != value:
            raise SystemExit(f"Conflicting manifest value for {key}: {name}")
        existing.set(name, value)
    if list(incoming):
        for child in incoming:
            add_or_merge(existing, child)

for manifest_file in sorted(dependency_dir.glob("*/AndroidManifest.xml")):
    lib = ET.parse(manifest_file).getroot()
    package = lib.get("package", "")
    if package and package != app_package:
        packages.add(package)
    for element in list(lib):
        if element.tag.endswith("}uses-sdk") or element.tag == "uses-sdk":
            continue
        if element.tag == "application":
            for child in element:
                if not any(name.startswith(TOOLS) for name in child.attrib):
                    add_or_merge(application, child)
                else:
                    clone = ET.fromstring(ET.tostring(child))
                    clone.attrib = {name: value for name, value in clone.attrib.items() if not name.startswith(TOOLS)}
                    add_or_merge(application, clone)
        else:
            clone = ET.fromstring(ET.tostring(element))
            clone.attrib = {name: value for name, value in clone.attrib.items() if not name.startswith(TOOLS)}
            add_or_merge(manifest, clone)

output.parent.mkdir(parents=True, exist_ok=True)
ET.ElementTree(manifest).write(output, encoding="utf-8", xml_declaration=True)
print(":".join(sorted(packages)))
