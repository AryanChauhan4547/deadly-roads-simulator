using UnrealBuildTool;

public class DeadlyRoadsParityTarget : TargetRules
{
    public DeadlyRoadsParityTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        // The 5.9 host preflight pins the engine before invoking UBT.
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("DeadlyRoadsRuntime");
    }
}
