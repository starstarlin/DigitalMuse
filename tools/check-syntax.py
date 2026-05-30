import re

# Read the file
with open('/Users/linxinyu/林星星/claude code/DigitalMuse/index.html', 'r', encoding='utf-8') as f:
    content = f.read()

# Extract JavaScript section
script_start = content.find('<script>')
script_end = content.find('</script>', script_start)
js_content = content[script_start+8:script_end]

# Find potentially problematic patterns
errors = []
# Look for patterns like: m && value, d && value, etc.
error_patterns = [
    r'\w+\s*\&\&\s*value',
    r'\w+\s*\&\&\s*value\s*\|',
    r'\?\.\s*value\s*\|',
]

for pattern in error_patterns:
    matches = re.findall(pattern, js_content)
    if matches:
        errors.extend(matches)
        print(f"Found potential errors matching pattern '{pattern}': {matches}")

if not errors:
    print("No obvious syntax errors found in the extracted JS.")
else:
    print(f"Found {len(errors)} potential syntax errors.")

    # Let's also look for malformed object declarations
    malformed_obj_pattern = r'{[^}]*\w+\s*\&\&\s*value[^}]*}'
    obj_matches = re.findall(malformed_obj_pattern, js_content[:10000])  # Check first 10K chars

    if obj_matches:
        print(f"Found potentially malformed objects: {obj_matches[:3]}")  # Show first 3