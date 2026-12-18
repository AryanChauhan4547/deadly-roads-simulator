using UnrealBuildTool;

public class DeadlyRoadsParityEditorTarget : TargetRules
{
    public DeadlyRoadsParityEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        // The 5.9 host preflight pins the engine before invoking UBT.
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("DeadlyRoadsRuntime");
    }
}
