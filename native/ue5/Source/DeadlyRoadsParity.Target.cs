using UnrealBuildTool;
using System.Collections.Generic;

public class DeadlyRoadsParityTarget : TargetRules
{
    public DeadlyRoadsParityTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        ExtraModuleNames.Add("DeadlyRoadsRuntime");
    }
}
