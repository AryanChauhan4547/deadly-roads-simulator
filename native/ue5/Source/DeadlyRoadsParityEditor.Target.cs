using UnrealBuildTool;
using System.Collections.Generic;

public class DeadlyRoadsParityEditorTarget : TargetRules
{
    public DeadlyRoadsParityEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        ExtraModuleNames.Add("DeadlyRoadsRuntime");
    }
}
