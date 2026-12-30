import os
import re
import sys

def minify_js(js_content):
    # Safe character-by-character minifier to strip comments and spaces
    output = []
    i = 0
    length = len(js_content)
    in_string = False
    string_char = None
    in_line_comment = False
    in_block_comment = False
    
    while i < length:
        char = js_content[i]
        
        # Handle line comments
        if in_line_comment:
            if char == '\n' or char == '\r':
                in_line_comment = False
                output.append('\n')
            i += 1
            continue
            
        # Handle block comments
        if in_block_comment:
            if char == '*' and i + 1 < length and js_content[i+1] == '/':
                in_block_comment = False
                i += 2
            else:
                i += 1
            continue
            
        # Handle string literals
        if in_string:
            if char == '\\': # escaped char
                output.append(char)
                if i + 1 < length:
                    output.append(js_content[i+1])
                i += 2
                continue
            if char == string_char:
                in_string = False
            output.append(char)
            i += 1
            continue
            
        # Detect comments and string literals
        if char == '/' and i + 1 < length and js_content[i+1] == '/':
            in_line_comment = True
            i += 2
            continue
        if char == '/' and i + 1 < length and js_content[i+1] == '*':
            in_block_comment = True
            i += 2
            continue
        if char in ["'", '"', '`']:
            in_string = True
            string_char = char
            output.append(char)
            i += 1
            continue
            
        # Just copy normal characters
        output.append(char)
        i += 1
        
    minified = "".join(output)
    
    # Clean up whitespace
    # Replace multiple newlines/whitespace with a single space
    lines = minified.splitlines()
    clean_lines = []
    for line in lines:
        stripped = line.strip()
        if stripped:
            clean_lines.append(stripped)
            
    # Combine lines: if a line ends with a word/number and next starts with one, keep a space
    combined = ""
    for j, line in enumerate(clean_lines):
        if not combined:
            combined = line
            continue
        
        last_char = combined[-1]
        first_char = line[0]
        
        # Check if we need a separator
        need_space = False
        if (last_char.isalnum() or last_char in ['_', '$']) and (first_char.isalnum() or first_char in ['_', '$']):
            need_space = True
            
        if need_space:
            combined += " " + line
        else:
            combined += line
            
    return combined

def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    src_path = os.path.join(script_dir, "bookmarklet_core.js")
    dest_path = os.path.join(script_dir, "bookmarklet_self_contained.js")
    
    print(f"Reading source file: {src_path}")
    with open(src_path, 'r', encoding='utf-8') as f:
        content = f.read()
        
    print("Minifying JS...")
    minified = minify_js(content)
    
    bookmarklet = f"javascript:{minified}"
    
    print(f"Writing self-contained bookmarklet: {dest_path}")
    with open(dest_path, 'w', encoding='utf-8') as f:
        f.write(bookmarklet)
        
    print("Minification complete!")
    print(f"Original size: {len(content)} bytes")
    print(f"Minified size: {len(bookmarklet)} bytes")

if __name__ == "__main__":
    main()
