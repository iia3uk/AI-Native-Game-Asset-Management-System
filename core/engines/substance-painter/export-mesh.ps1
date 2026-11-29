param(
    [Parameter(Mandatory = $true)][string] $Assimp,
    [Parameter(Mandatory = $true)][string] $InputFile,
    [Parameter(Mandatory = $true)][string] $OutputFile
)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;

public static class PainterMeshExport {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr LoadLibraryEx(string path, IntPtr reserved, uint flags);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi, ExactSpelling = true, SetLastError = true)]
    private static extern IntPtr GetProcAddress(IntPtr module, string name);
    [DllImport("kernel32.dll")]
    private static extern bool FreeLibrary(IntPtr module);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    private delegate IntPtr Import(byte[] data, uint length, uint flags, string format);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    private delegate int Export(IntPtr scene, string format, string path, uint flags);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    private delegate void Release(IntPtr scene);

    private static T Find<T>(IntPtr module, string name) where T : class {
        IntPtr proc = GetProcAddress(module, name);
        if (proc == IntPtr.Zero) throw new Win32Exception();
        return Marshal.GetDelegateForFunctionPointer(proc, typeof(T)) as T;
    }

    public static void Convert(string library, string input, string output) {
        const uint LibrarySearch = 0x00001100; // DLL directory and default OS directories.
        IntPtr module = LoadLibraryEx(library, IntPtr.Zero, LibrarySearch);
        if (module == IntPtr.Zero) throw new Win32Exception();
        try {
            var import = Find<Import>(module, "aiImportFileFromMemory");
            var export = Find<Export>(module, "aiExportScene");
            var release = Find<Release>(module, "aiReleaseImport");
            byte[] data = File.ReadAllBytes(input);
            IntPtr scene = import(data, (uint)data.Length, 8, "assbin");
            if (scene == IntPtr.Zero) throw new InvalidDataException("Painter scene import failed.");
            try {
                if (export(scene, "gltf2", output, 0) != 0)
                    throw new InvalidDataException("Painter scene export failed.");
            } finally { release(scene); }
        } finally { FreeLibrary(module); }
    }
}
'@
[PainterMeshExport]::Convert($Assimp, $InputFile, $OutputFile)
