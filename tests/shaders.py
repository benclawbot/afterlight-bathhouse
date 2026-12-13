"""Compile/link the shader pairs against a native headless OpenGL ES 3 context."""
import ctypes as c
import os
import re
from pathlib import Path
os.environ.setdefault('EGL_PLATFORM','surfaceless')
egl=c.CDLL('libEGL.so.1'); gl=c.CDLL('libGLESv2.so.2')
V=c.c_void_p; I=c.c_int; U=c.c_uint; S=c.c_char_p
def func(lib, name, result, *args):
    f=getattr(lib,name);f.restype=result;f.argtypes=args;return f
ep=func(egl,'eglGetDisplay',V,V)(None)
x=I();y=I()
assert func(egl,'eglInitialize',U,V,c.POINTER(I),c.POINTER(I))(ep,c.byref(x),c.byref(y)), 'EGL init failed'
assert func(egl,'eglBindAPI',U,U)(0x30a0)
attrs=(I*9)(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3038)
conf=V();count=I()
assert func(egl,'eglChooseConfig',U,V,c.POINTER(I),c.POINTER(V),I,c.POINTER(I))(ep,attrs,c.byref(conf),1,c.byref(count)) and count.value
surface=func(egl,'eglCreatePbufferSurface',V,V,V,c.POINTER(I))(ep,conf,(I*5)(0x3057,64,0x3056,64,0x3038))
ctx=func(egl,'eglCreateContext',V,V,V,V,c.POINTER(I))(ep,conf,None,(I*3)(0x3098,3,0x3038))
assert ctx and func(egl,'eglMakeCurrent',U,V,V,V,V)(ep,surface,surface,ctx), 'EGL GLES3 context failed'
new_shader=func(gl,'glCreateShader',U,U)
source=func(gl,'glShaderSource',None,U,I,c.POINTER(S),c.POINTER(I))
compile_shader=func(gl,'glCompileShader',None,U)
shader_result=func(gl,'glGetShaderiv',None,U,U,c.POINTER(I))
shader_log=func(gl,'glGetShaderInfoLog',None,U,I,c.POINTER(I),V)
new_program=func(gl,'glCreateProgram',U)
attach=func(gl,'glAttachShader',None,U,U)
link=func(gl,'glLinkProgram',None,U)
program_result=func(gl,'glGetProgramiv',None,U,U,c.POINTER(I))
program_log=func(gl,'glGetProgramInfoLog',None,U,I,c.POINTER(I),V)
def shader(kind, text):
    val=S(text.encode());s=new_shader(kind);source(s,1,c.pointer(val),None);compile_shader(s)
    ok=I();shader_result(s,0x8b81,c.byref(ok))
    if not ok.value:
        msg=c.create_string_buffer(8192);shader_log(s,len(msg),None,msg);raise AssertionError(msg.value.decode())
    return s
def check(name, vst, fst):
    pre='#version 300 es\nprecision highp float;\nprecision highp int;\n'
    vp=pre+'#define varying out\nin vec3 position; in vec2 uv; uniform mat4 modelMatrix,modelViewMatrix,projectionMatrix;\n'+vst
    fp=pre+'#define varying in\n#define texture2D texture\nout vec4 result;\n#define gl_FragColor result\nuniform vec3 cameraPosition;\n'+fst
    program=new_program();attach(program,shader(0x8b31,vp));attach(program,shader(0x8b30,fp));link(program)
    ok=I();program_result(program,0x8b82,c.byref(ok))
    if not ok.value:
        msg=c.create_string_buffer(8192);program_log(program,len(msg),None,msg);raise AssertionError(msg.value.decode())
    print(name, 'compiled and linked')
base=Path(__file__).resolve().parents[1]
light=(base/'dist/lighting.js').read_text()
main=(base/'dist/main.js').read_text()
check('HDR/SSAO/volume',*(re.search(r'const '+v+r'=\x60([\s\S]*?)\x60;',light)[1] for v in ('vertex','fragment')))
pairs=zip(re.findall(r'vertexShader:\x60([\s\S]*?)\x60',main),re.findall(r'fragmentShader:\x60([\s\S]*?)\x60',main))
for name,pair in zip(('planar reflection','dust particles'),pairs):check(name,*pair)
