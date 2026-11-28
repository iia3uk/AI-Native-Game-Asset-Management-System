namespace AssetViewer.UnityBundle.Objects.Materials;

internal static class HdrpMaterialProperties
{
    public static bool IsNumber(string name) => name is
        "_MaterialID" or "_MetallicRemapMin" or "_MetallicRemapMax" or "_AORemapMin" or "_AORemapMax" or
        "_SmoothnessRemapMin" or "_SmoothnessRemapMax" or "_AlphaRemapMin" or "_AlphaRemapMax" or
        "_SurfaceType" or "_BlendMode" or "_AlphaSrcBlend" or "_AlphaDstBlend" or "_CullMode" or "_CullModeForward" or
        "_AlphaCutoffEnable" or "_AlphaCutoff" or "_DoubleSidedEnable" or "_DoubleSidedNormalMode" or
        "_EnableBlendModePreserveSpecularLighting" or "_UVBase" or "_UVDetail" or "_UVEmissive" or
        "_NormalScale" or "_NormalMapSpace" or "_AlbedoAffectEmissive" or "_EmissiveExposureWeight" or
        "_RefractionModel" or "_DistortionEnable" or "_DistortionOnly" or "_EnableGeometricSpecularAA" or
        "_DetailAlbedoScale" or "_DetailNormalScale" or "_DetailSmoothnessScale" or "_LinkDetailsWithBase";

    public static bool IsVector(string name) => name is
        "_UVMappingMask" or "_UVDetailsMappingMask" or "_UVMappingMaskEmissive" or "_DoubleSidedConstants" or
        "_EmissiveColor" or "_SpecularColor" or "_UnlitColor";
}
